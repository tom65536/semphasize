import { describe, expect, it } from "vitest";
import { prune } from "../../scripts/prune.mjs";
import { createStaticModel } from "./static-model";

describe("static model", () => {
  const tokenizer = {
    version: "1.0",
    normalizer: { type: "Lowercase" },
    pre_tokenizer: { type: "Metaspace", replacement: "▁", prepend_scheme: "always" },
    decoder: null,
    model: {
      type: "Unigram",
      unk_id: 0,
      vocab: [
        ["[UNK]", 0],
        ["▁car", -1],
        ["▁кот", -2],
        ["▁cat", -3],
        ["▁rare", -4],
        ["x", -5],
      ] as [string, number][],
    },
  };
  // One row of three values per token; the last one is cut off.
  const matrix = new Float32Array([0, 0, 7, 3, 0, 7, 9, 9, 7, 0, 0.5, 7, 1, 1, 7, 2, 2, 7]);

  it("keeps English and German tokens whatever their score, and fewer dimensions", () => {
    const result = prune(tokenizer, matrix, 3, 2);
    expect(result.tokenizer.model.vocab.map(([token]) => token)).toEqual([
      "[UNK]",
      "▁car",
      "▁cat",
      "▁rare",
      "x",
    ]);
    expect(result.data.byteLength).toBe(5 * (4 + 2));
  });

  it("embeds a text as the mean of its token vectors", async () => {
    const { data, tokenizer: small } = prune(tokenizer, matrix, 3, 2);
    const model = createStaticModel(small, data.buffer as ArrayBuffer, 2);
    const [car, both, nothing] = await model.embed(["Car", "car cat", "zzz"]);
    expect([...car!]).toEqual([1, 0]);
    // The long vector weighs more than the short one, as in the original model.
    expect(both![0]).toBeGreaterThan(0.98);
    expect([...nothing!]).toEqual([0, 0]);
  });
});
