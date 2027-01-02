import { describe, expect, it } from "vitest";
import { chunkOffsets, chunkText } from "./embedder";
import { buildPrompt, decodeSpans, splitWords, type Encoder } from "./gliner";
import { toPieces } from "./layers";

const encoder: Encoder = {
  encode: (word) => (word.length > 5 ? [7, 8] : [7]),
  entity: 100,
  separator: 101,
  end: 1,
  maxTokens: 20,
};

describe("GLiNER input and output", () => {
  it("splits words, keeping hyphenated ones together", () => {
    expect(splitWords("Müller-Lüdenscheid kam, sah.").map((word) => word.text)).toEqual([
      "Müller-Lüdenscheid",
      "kam",
      ",",
      "sah",
      ".",
    ]);
  });

  it("puts the categories first and numbers the words of the text", () => {
    const prompt = buildPrompt(encoder, ["person"], splitWords("Angela kam"));
    expect(prompt.ids).toEqual([100, 7, 8, 101, 7, 8, 7, 1]);
    expect(prompt.wordMask).toEqual([0, 0, 0, 0, 1, 0, 2, 0]);
    expect(prompt.words).toBe(2);
  });

  it("drops words that do not fit into the model", () => {
    const prompt = buildPrompt(encoder, ["a"], splitWords("b ".repeat(40)));
    expect(prompt.ids.length).toBeLessThanOrEqual(20);
    expect(prompt.words).toBeLessThan(40);
  });

  it("takes the best spans that do not overlap", () => {
    const words = splitWords("New York City");
    // 3 words, width 2, 2 categories.
    const logits = new Array<number>(12).fill(-9);
    logits[0 * 2 * 2 + 1 * 2 + 0] = 3; // "New York", category 0
    logits[1 * 2 * 2 + 0 * 2 + 1] = 2; // "York", category 1: overlaps
    logits[2 * 2 * 2 + 0 * 2 + 1] = 1; // "City", category 1
    const found = decodeSpans(logits, words, 3, 2, 2, 0.5);
    expect(found.map((e) => ["New York City".slice(e.start, e.end), e.label])).toEqual([
      ["New York", 0],
      ["City", 1],
    ]);
  });

  it("finds the place of a passage in a paragraph with line breaks", () => {
    const paragraph = "  Angela\n   Merkel came to town. ";
    const [chunk] = chunkText(paragraph, 3);
    const offsets = chunkOffsets(paragraph, chunk!);
    const from = chunk!.text.indexOf("Merkel");
    expect(paragraph.slice(offsets[from], offsets[from + 6])).toBe("Merkel");
  });

  it("marks a passage inside a similar sentence of another profile", () => {
    const pieces = toPieces([
      { start: 0, end: 20, layer: "semantic", profileId: "s", priority: 0 },
      { start: 5, end: 9, layer: "entity", profileId: "e", priority: 1 },
    ]);
    expect(pieces.map((piece) => piece.semantic?.profileId)).toEqual(["s", "e", "s"]);
  });
});
