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

/**
 * Unites every hit on the left with its partners. If there are too many pairs,
 * only those are kept that highlight something new.
 */
function pairs(left: Hit[], partners: (a: Hit, use: (b: Hit) => void) => void): Hit[] {
  let total = 0;
  for (const a of left) {
    partners(a, () => total++);
    if (total > MAX_HITS) break;
  }
  const sparse = total > MAX_HITS;
  const result = new Hits();
  const usedLeft = new Set<Hit>();
  const usedRight = new Set<Hit>();
  for (const a of left) {
    partners(a, (b) => {
      if (sparse && usedLeft.has(a) && usedRight.has(b)) return;
      usedLeft.add(a);
      usedRight.add(b);
      result.add(unite(a, b));
    });
  }
  return result.list();
}

function near(left: Hit[], right: Hit[], max: number, ordered: boolean): Hit[] {
  const byEnd = [...right].sort((a, b) => a.to - b.to);
  return pairs(left, (a, use) => {
    between(right, (b) => b.from, a.to + 1, a.to + 1 + max, use);
    if (!ordered) between(byEnd, (b) => b.to, a.from - 1 - max, a.from - 1, use);
  });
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
  return pairs(left, (a, use) => inScope(a, right, unit, max, use));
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

type Kind = "W" | "A" | "S" | "P";
/** Backtracking limit of one window check. */
const MAX_STEPS = 2000;

/**
 * Picks one hit per item without using a word twice. `forced` must be part of
 * the choice. For `W` the items have to appear in their order.
 */
function choose(candidates: Hit[][], max: number, kind: Kind, forced?: [number, Hit]): Hit | null {
  let steps = 0;
  const pick = (index: number, chosen: Hit | null): Hit | null => {
    if (index === candidates.length) {
      const words = chosen!.to - chosen!.from + 1 - chosen!.words.length;
      return (kind === "W" || kind === "A") && words > max ? null : chosen;
    }
    for (const hit of forced?.[0] === index ? [forced[1]] : candidates[index]!) {
      if (++steps > MAX_STEPS) return null;
      if (chosen && !disjoint(chosen, hit)) continue;
      if (kind === "W" && chosen && (hit.from <= chosen.to || hit.from - chosen.to - 1 > max)) {
        continue;
      }
      // A forced hit of a later item must not be taken away.
      if (forced && forced[0] > index && !disjoint(hit, forced[1])) continue;
      const found = pick(index + 1, chosen ? unite(chosen, hit) : hit);
      if (found) return found;
    }
    return null;
  };
  return pick(0, null);
}

/** All items within one common window, which slides over the hits. */
function window(items: Hit[][], max: number, kind: Kind): Hit[] {
  const width = items.reduce(
    (sum, hits) => sum + hits.reduce((size, hit) => Math.max(size, hit.to - hit.from + 1), 0),
    0,
  );
  const unit = kind === "S" ? "sentence" : kind === "P" ? "paragraph" : null;
  const position = (hit: Hit): number => (unit ? first(hit, unit) : hit.from);
  const starts = items
    .flatMap((hits, item) => hits.map((hit) => ({ hit, item })))
    .sort((a, b) => a.hit.from - b.hit.from);
  const sorted = items.map((hits) => [...hits].sort((a, b) => position(a) - position(b)));
  const end = sorted.map(() => 0);

  const result = new Hits();
  const covered = new Set<number>();
  let previous = "";
  for (const { hit: start, item } of starts) {
    const limit = unit ? first(start, unit) + max : start.from + max + width - 1;
    const fits = (hit: Hit): boolean => (unit ? last(hit, unit) : hit.to) <= limit;
    for (const [i, hits] of sorted.entries()) {
      while (end[i]! < hits.length && position(hits[end[i]!]!) <= limit) end[i]!++;
    }
    // A window that ends where the last successful one did offers nothing new.
    const reach = end.join();
    if (reach === previous) continue;

    const candidates = sorted.map((hits, i) => {
      if (i === item) return [start];
      const from = lowerBound(hits, position(start), position);
      return hits.slice(from, end[i]).filter((hit) => hit.from >= start.from && fits(hit));
    });
    // Other occurrences of the start item inside the window count as well.
    const own = sorted[item]!;
    candidates[item] = [
      start,
      ...own
        .slice(lowerBound(own, position(start), position), end[item])
        .filter((hit) => hit !== start && hit.from >= start.from && fits(hit)),
    ];
    const best = choose(candidates, max, kind, [item, start]);
    if (!best) continue;
    previous = reach;
    result.add(best);
    best.leaves.forEach((leaf) => covered.add(leaf));
    candidates.forEach((hits, i) => {
      for (const hit of hits) {
        if (hit.leaves.every((leaf) => covered.has(leaf))) continue;
        const found = choose(candidates, max, kind, [i, hit]);
        if (!found) continue;
        result.add(found);
        found.leaves.forEach((leaf) => covered.add(leaf));
      }
    });
  }
  return result.list();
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
