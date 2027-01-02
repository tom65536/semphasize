/**
 * Input and output of a span based GLiNER model (arXiv 2311.08526): the
 * categories go in front of the text, every span of words gets a score per
 * category.
 */
export interface Word {
  start: number;
  end: number;
  text: string;
}

export interface Entity {
  start: number;
  end: number;
  /** Index of the category. */
  label: number;
  score: number;
}

/** As the model was trained: words with inner hyphens, every other sign alone. */
const WORD = /[\p{L}\p{M}\p{N}_]+(?:[-_][\p{L}\p{M}\p{N}_]+)*|[^\s]/gu;

export function splitWords(text: string): Word[] {
  return Array.from(text.matchAll(WORD), (match) => ({
    start: match.index,
    end: match.index + match[0].length,
    text: match[0],
  }));
}

export interface Encoder {
  /** Token ids of one word, without special tokens. */
  encode(word: string): number[];
  entity: number;
  separator: number;
  end: number;
  maxTokens: number;
}

export interface Prompt {
  ids: number[];
  /** Number of the word (from 1) at its first token, 0 elsewhere. */
  wordMask: number[];
  /** Words of the text that fit into the model. */
  words: number;
}

export function buildPrompt(
  encoder: Encoder,
  labels: readonly string[],
  words: readonly Word[],
): Prompt {
  const ids: number[] = [];
  for (const label of labels) {
    ids.push(encoder.entity);
    for (const word of splitWords(label)) ids.push(...encoder.encode(word.text));
  }
  ids.push(encoder.separator);
  const wordMask = ids.map(() => 0);
  let count = 0;
  for (const word of words) {
    const tokens = encoder.encode(word.text);
    if (ids.length + tokens.length + 1 > encoder.maxTokens) break;
    count++;
    tokens.forEach((token, i) => {
      ids.push(token);
      wordMask.push(i === 0 ? count : 0);
    });
  }
  ids.push(encoder.end);
  wordMask.push(0);
  return { ids, wordMask, words: count };
}

/**
 * Takes the best spans above the threshold that do not overlap. `logits` holds
 * `words * width * labels` values.
 */
export function decodeSpans(
  logits: ArrayLike<number>,
  words: readonly Word[],
  count: number,
  width: number,
  labels: number,
  threshold: number,
): Entity[] {
  const found: (Entity & { first: number; last: number })[] = [];
  for (let first = 0; first < count; first++) {
    for (let length = 0; length < width && first + length < count; length++) {
      for (let label = 0; label < labels; label++) {
        const score = 1 / (1 + Math.exp(-logits[(first * width + length) * labels + label]!));
        if (score < threshold) continue;
        const last = first + length;
        const { start } = words[first]!;
        found.push({ start, end: words[last]!.end, label, score, first, last });
      }
    }
  }
  const taken: typeof found = [];
  for (const span of found.sort((a, b) => b.score - a.score)) {
    if (taken.every((other) => span.last < other.first || span.first > other.last)) {
      taken.push(span);
    }
  }
  return taken
    .sort((a, b) => a.first - b.first)
    .map(({ start, end, label, score }) => ({ start, end, label, score }));
}
