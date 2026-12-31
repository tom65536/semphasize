export interface Token {
  /** NFC text without soft hyphens. */
  text: string;
  /** Character range in the paragraph. */
  start: number;
  end: number;
  /** Word positions; an overlaid token may span several. */
  from: number;
  to: number;
  sentence: number;
  paragraph: number;
  /** Additional token that keeps the special characters, e.g. `C++`. */
  overlay: boolean;
}

// Soft hyphens and joiners belong to the word, `@` is not a separator.
const WORD = /[\p{L}\p{M}\p{N}@\u00ad\u200c\u200d]+/gu;
const CHUNK = /[^\s\u200b]+/g;
const QUOTES = `"'\u00ab\u00bb\u2018\u2019\u201a\u201c\u201d\u201e\u2039\u203a`;
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

const clean = (text: string): string => text.replace(/[\u00ad\u200c\u200d]/g, "").normalize("NFC");

function count(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** Removes surrounding quotes and brackets and trailing sentence punctuation. */
export function trimChunk(chunk: string): { start: number; end: number } {
  let start = 0;
  let end = chunk.length;
  for (;;) {
    const inner = chunk.slice(start, end);
    const first = inner[0] ?? "";
    const last = inner[inner.length - 1] ?? "";
    const opener = PAIRS[last];
    if (first && (QUOTES.includes(first) || "([{".includes(first))) start++;
    else if (last && (QUOTES.includes(last) || ".,;:!?\u2026".includes(last))) end--;
    // Keep a closing bracket that belongs to the text, as in `f(x)`.
    else if (opener && count(inner, last) > count(inner, opener)) end--;
    else return { start, end };
  }
}

const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });

export interface Paragraph {
  /** Tokens with `from`, `to` and `sentence` counted from the start of the paragraph. */
  tokens: Token[];
  words: number;
  sentences: number;
}

export function tokenizeParagraph(text: string): Paragraph {
  // Line breaks of the HTML source do not end a sentence.
  const flat = text.replace(/[\r\n]/g, " ");
  const starts = Array.from(sentences.segment(flat), (part) => part.index);

  const tokens: Token[] = [];
  let words = 0;
  let sentence = 0;
  const add = (start: number, end: number, from: number, to: number, overlay: boolean): void => {
    const token = clean(text.slice(start, end));
    if (!token) return;
    while (sentence + 1 < starts.length && starts[sentence + 1]! <= start) sentence++;
    tokens.push({ text: token, start, end, from, to, sentence, paragraph: 0, overlay });
  };

  for (const chunk of text.matchAll(CHUNK)) {
    const base = Array.from(chunk[0].matchAll(WORD)).filter((word) => clean(word[0]) !== "");
    if (base.length === 0) continue;
    const trimmed = trimChunk(chunk[0]);
    const inner = chunk[0].slice(trimmed.start, trimmed.end);
    const single = base.length === 1 && base[0]![0] === inner;
    if (!single) {
      add(
        chunk.index + trimmed.start,
        chunk.index + trimmed.end,
        words,
        words + base.length - 1,
        true,
      );
    }
    for (const word of base) {
      const start = chunk.index + word.index;
      add(start, start + word[0].length, words, words, false);
      words++;
    }
  }
  return { tokens, words, sentences: Math.max(starts.length, 1) };
}

/** Numbers words, sentences and paragraphs across the whole document. */
export function combine(paragraphs: readonly Paragraph[]): Token[] {
  const result: Token[] = [];
  let words = 0;
  let sentence = 0;
  paragraphs.forEach((paragraph, index) => {
    for (const token of paragraph.tokens) {
      result.push({
        ...token,
        from: token.from + words,
        to: token.to + words,
        sentence: token.sentence + sentence,
        paragraph: index,
      });
    }
    words += paragraph.words;
    sentence += paragraph.sentences;
  });
  return result;
}
