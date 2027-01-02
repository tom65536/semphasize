/** A piece of a paragraph that is embedded and highlighted as a whole. */
export interface Chunk {
  start: number;
  end: number;
  text: string;
}

/** Shorter text carries too little meaning to be compared. */
export const MIN_CHUNK_LENGTH = 21;
/** Keeps a chunk below the 128 tokens the model reads. */
const MAX_WORDS = 70;

const sentences = new Intl.Segmenter(undefined, { granularity: "sentence" });

/** One chunk per sentence; very long sentences are split between words. */
export function chunkText(text: string, minLength = MIN_CHUNK_LENGTH): Chunk[] {
  const chunks: Chunk[] = [];
  const add = (from: number, to: number): void => {
    const raw = text.slice(from, to);
    const start = from + raw.length - raw.trimStart().length;
    const end = from + raw.trimEnd().length;
    const content = text.slice(start, end).replace(/\s+/g, " ");
    if (content.length >= minLength) chunks.push({ start, end, text: content });
  };

  // Line breaks of the HTML source do not end a sentence.
  for (const sentence of sentences.segment(text.replace(/[\r\n]/g, " "))) {
    const words = Array.from(sentence.segment.matchAll(/\S+/g), (word) => word.index);
    for (let i = 0; i === 0 || i < words.length; i += MAX_WORDS) {
      const from = i === 0 ? 0 : words[i]!;
      const to = words[i + MAX_WORDS] ?? sentence.segment.length;
      add(sentence.index + from, sentence.index + to);
    }
  }
  return chunks;
}

/**
 * For every position in the text of a chunk the position in the paragraph:
 * the chunk text has single spaces where the paragraph has runs of white space.
 */
export function chunkOffsets(paragraph: string, chunk: Chunk): number[] {
  const offsets: number[] = [];
  let space = false;
  for (let i = chunk.start; i < chunk.end; i++) {
    const blank = /\s/.test(paragraph[i]!);
    if (!blank || !space) offsets.push(i);
    space = blank;
  }
  offsets.push(chunk.end);
  return offsets;
}
