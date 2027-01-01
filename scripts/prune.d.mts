export function prune(
  tokenizer: object,
  embeddings: Float32Array,
  sourceDim: number,
  dim: number,
): {
  data: Uint8Array;
  tokenizer: { model: { vocab: [string, number][] } };
};
