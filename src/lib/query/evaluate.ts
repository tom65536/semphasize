import type { Node, Scope } from "./parser";
import { compilePieces, type Options } from "./pattern";
import type { Token } from "./tokenizer";

export interface Hit {
  from: number;
  to: number;
  sentenceFrom: number;
  sentenceTo: number;
  paragraphFrom: number;
  paragraphTo: number;
  /** Positions taken by search terms; the rest of the range are other words. */
  words: number[];
  /** Indexes of the matched tokens, which get highlighted. */
  leaves: number[];
}

/** Upper bound per node, so that no query can exhaust the memory. */
const MAX_HITS = 20_000;

export type Evaluator = (tokens: readonly Token[]) => Hit[];

const union = (a: number[], b: number[]): number[] => [...new Set([...a, ...b])];

/** Collects hits, merging those over the same word range. */
class Hits {
  private readonly byRange = new Map<string, Hit>();

  add(hit: Hit, key = `${hit.from}:${hit.to}`): void {
    const known = this.byRange.get(key);
    if (known) {
      known.words = union(known.words, hit.words);
      known.leaves = union(known.leaves, hit.leaves);
    } else if (this.byRange.size < MAX_HITS) this.byRange.set(key, hit);
  }

  list(): Hit[] {
    return [...this.byRange.values()].sort((a, b) => a.from - b.from || a.to - b.to);
  }
}

function unite(a: Hit, b: Hit): Hit {
  return {
    from: Math.min(a.from, b.from),
    to: Math.max(a.to, b.to),
    sentenceFrom: Math.min(a.sentenceFrom, b.sentenceFrom),
    sentenceTo: Math.max(a.sentenceTo, b.sentenceTo),
    paragraphFrom: Math.min(a.paragraphFrom, b.paragraphFrom),
    paragraphTo: Math.max(a.paragraphTo, b.paragraphTo),
    words: union(a.words, b.words),
    leaves: union(a.leaves, b.leaves),
  };
}

/** No word is used by both hits; one may still lie in a gap of the other. */
const disjoint = (a: Hit, b: Hit): boolean =>
  a.to < b.from || b.to < a.from || !b.words.some((word) => a.words.includes(word));

/** First index whose key is at least `value`; `list` is sorted by that key. */
function lowerBound(list: readonly Hit[], value: number, key: (hit: Hit) => number): number {
  let low = 0;
  let high = list.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (key(list[middle]!) < value) low = middle + 1;
    else high = middle;
  }
  return low;
}

/** Calls `use` for all hits whose key lies in `[min, max]`. */
function between(
  list: readonly Hit[],
  key: (hit: Hit) => number,
  min: number,
  max: number,
  use: (hit: Hit) => void,
): void {
  for (let i = lowerBound(list, min, key); i < list.length && key(list[i]!) <= max; i++) {
    use(list[i]!);
  }
}

function near(left: Hit[], right: Hit[], max: number, ordered: boolean): Hit[] {
  const result = new Hits();
  const byEnd = [...right].sort((a, b) => a.to - b.to);
  for (const a of left) {
    between(
      right,
      (b) => b.from,
      a.to + 1,
      a.to + 1 + max,
      (b) => result.add(unite(a, b)),
    );
    if (!ordered) {
      between(
        byEnd,
        (b) => b.to,
        a.from - 1 - max,
        a.from - 1,
        (b) => result.add(unite(a, b)),
      );
    }
  }
  return result.list();
}

type Unit = "sentence" | "paragraph";
const first = (hit: Hit, unit: Unit): number =>
  unit === "sentence" ? hit.sentenceFrom : hit.paragraphFrom;
const last = (hit: Hit, unit: Unit): number =>
  unit === "sentence" ? hit.sentenceTo : hit.paragraphTo;

/** Calls `use` for all hits at most `max` units away from `a`. */
function inScope(a: Hit, others: readonly Hit[], unit: Unit, max: number, use: (b: Hit) => void) {
  // `others` is sorted by position, so also by `first`.
  const lowest = first(a, unit) - max;
  let i = lowerBound(others, lowest, (b) => first(b, unit));
  // Hits that begin earlier may still reach into the range.
  while (i > 0 && last(others[i - 1]!, unit) >= lowest) i--;
  for (; i < others.length && first(others[i]!, unit) <= last(a, unit) + max; i++) {
    const b = others[i]!;
    if (last(b, unit) >= lowest && disjoint(a, b)) use(b);
  }
}

function scoped(left: Hit[], right: Hit[], unit: Unit, max: number): Hit[] {
  const result = new Hits();
  for (const a of left) inScope(a, right, unit, max, (b) => result.add(unite(a, b)));
  return result.list();
}

function without(left: Hit[], right: Hit[], scope: Scope): Hit[] {
  return left.filter((a) => {
    let found = false;
    if (scope === "word") {
      between(
        right,
        (b) => b.from,
        a.to + 1,
        a.to + 1,
        () => (found = true),
      );
    } else {
      inScope(a, right, scope, 0, () => (found = true));
    }
    return !found;
  });
}

/** All items within one common window. */
function window(items: Hit[][], max: number, kind: "W" | "A" | "S" | "P"): Hit[] {
  const widest = items.map((hits) =>
    hits.reduce((size, hit) => Math.max(size, hit.words.length), 0),
  );
  let partial = items[0]!;
  for (let i = 1; i < items.length; i++) {
    // Words that later items can still fill in (only without a fixed order).
    const slack = kind === "A" ? widest.slice(i + 1).reduce((sum, size) => sum + size, 0) : 0;
    const next = items[i]!;
    const result = new Hits();
    for (const a of partial) {
      const add = (b: Hit): void => {
        if (!disjoint(a, b)) return;
        const hit = unite(a, b);
        if (kind === "S" && hit.sentenceTo - hit.sentenceFrom > max) return;
        if (kind === "P" && hit.paragraphTo - hit.paragraphFrom > max) return;
        if (
          (kind === "W" || kind === "A") &&
          hit.to - hit.from + 1 - hit.words.length > max + slack
        ) {
          return;
        }
        // Keep combinations apart that leave different words free.
        result.add(hit, `${hit.from}:${hit.to}:${[...hit.words].sort((x, y) => x - y).join()}`);
      };
      if (kind === "S" || kind === "P") {
        inScope(a, next, kind === "S" ? "sentence" : "paragraph", max, add);
      } else if (kind === "W") {
        between(next, (b) => b.from, a.to + 1, a.to + 1 + max, add);
      } else {
        const reach = max + slack + widest[i]!;
        between(next, (b) => b.from, a.from - reach, a.to + 1 + max + slack, add);
      }
    }
    partial = result.list();
  }
  return partial;
}

export function compileQuery(node: Node, options: Options): Evaluator {
  const compile = (child: Node): Evaluator => compileQuery(child, options);
  switch (node.type) {
    case "leaf": {
      const matches = compilePieces(node.pieces, options);
      return (tokens) => {
        const result = new Hits();
        tokens.forEach((token, index) => {
          if (!matches(token.text, token.overlay)) return;
          result.add({
            from: token.from,
            to: token.to,
            sentenceFrom: token.sentence,
            sentenceTo: token.sentence,
            paragraphFrom: token.paragraph,
            paragraphTo: token.paragraph,
            words: Array.from({ length: token.to - token.from + 1 }, (_, i) => token.from + i),
            leaves: [index],
          });
        });
        return result.list();
      };
    }
    case "or": {
      const items = node.items.map(compile);
      return (tokens) => {
        const result = new Hits();
        for (const item of items) for (const hit of item(tokens)) result.add({ ...hit });
        return result.list();
      };
    }
    case "near": {
      const [left, right] = [compile(node.left), compile(node.right)];
      return (tokens) => near(left(tokens), right(tokens), node.max, node.ordered);
    }
    case "scope": {
      const [left, right] = [compile(node.left), compile(node.right)];
      return (tokens) => scoped(left(tokens), right(tokens), node.scope, node.max);
    }
    case "not": {
      const [left, right] = [compile(node.left), compile(node.right)];
      return (tokens) => without(left(tokens), right(tokens), node.scope);
    }
    case "window": {
      const items = node.items.map(compile);
      return (tokens) =>
        window(
          items.map((item) => item(tokens)),
          node.max,
          node.kind,
        );
    }
  }
}

/** Number of hits that do not overlap each other. */
export function countDistinct(hits: readonly Hit[]): number {
  let count = 0;
  let end = -1;
  for (const hit of [...hits].sort((a, b) => a.to - b.to)) {
    if (hit.from > end) {
      count++;
      end = hit.to;
    }
  }
  return count;
}
