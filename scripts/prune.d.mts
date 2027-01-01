export function prune(
  tokenizer: object,
  embeddings: Float32Array,
  dim: number,
  keep: number,
): {
  data: Uint8Array;
  tokenizer: { model: { vocab: [string, number][] } };
};
