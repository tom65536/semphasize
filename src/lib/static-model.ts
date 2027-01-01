import { Tokenizer } from "@huggingface/tokenizers";
import type { Model } from "./engine";
import { normalize } from "./similarity";

/**
 * Static embeddings (Model2Vec): the vector of a text is the mean of the vectors
 * of its tokens. `data` holds one scale per row and then the rows as bytes.
 */
export function createStaticModel(tokenizerJson: unknown, data: ArrayBuffer, dim: number): Model {
  const tokenizer = new Tokenizer(tokenizerJson as object, {});
  const rows = data.byteLength / (4 + dim);
  const scales = new Float32Array(data, 0, rows);
  const values = new Int8Array(data, rows * 4);
  const unknown = (tokenizerJson as { model: { unk_id?: number } }).model.unk_id ?? 1;

  const embed = (text: string): Float32Array => {
    const vector = new Float32Array(dim);
    for (const id of tokenizer.encode(text, { add_special_tokens: false }).ids) {
      if (id === unknown) continue;
      for (let i = 0; i < dim; i++) {
        vector[i] = vector[i]! + values[id * dim + i]! * scales[id]!;
      }
    }
    // The mean has the same direction as the sum.
    return normalize(vector);
  };
  return { embed: async (texts) => texts.map(embed) };
}
