/** Shrinks a Model2Vec model with a Unigram tokenizer for English and German. */

/** Tokens made of letters of the two languages, digits, punctuation and symbols. */
const EN_DE = /^[▁A-Za-zÄÖÜäöüßéè\p{N}\p{P}\p{S}]+$/u;

/**
 * Keeps the English and German tokens, the first `dim` of `sourceDim` dimensions
 * (they are ordered by importance) and 8 bits per value. Tokens must not be
 * selected by their score: many frequent words were added with a low one.
 * The result is the tokenizer and a binary of one float scale per row followed
 * by the rows as signed bytes.
 */
export function prune(tokenizer, embeddings, sourceDim, dim) {
  const { vocab, unk_id: unk } = tokenizer.model;
  const chosen = vocab
    .map(([token, score], id) => ({ token, score, id }))
    .filter(({ token, id }) => id !== unk && EN_DE.test(token));
  const rows = [{ token: vocab[unk][0], score: vocab[unk][1], id: unk }, ...chosen];

  const scales = new Float32Array(rows.length);
  const values = new Int8Array(rows.length * dim);
  rows.forEach(({ id }, row) => {
    const source = embeddings.subarray(id * sourceDim, id * sourceDim + dim);
    let max = 0;
    for (const value of source) max = Math.max(max, Math.abs(value));
    scales[row] = max / 127;
    if (max > 0)
      for (let i = 0; i < dim; i++) values[row * dim + i] = Math.round(source[i] / scales[row]);
  });

  const data = new Uint8Array(scales.byteLength + values.byteLength);
  data.set(new Uint8Array(scales.buffer));
  data.set(new Uint8Array(values.buffer), scales.byteLength);

  const { normalizer, pre_tokenizer, decoder, version } = tokenizer;
  return {
    data,
    tokenizer: {
      version,
      truncation: null,
      padding: null,
      added_tokens: [],
      normalizer,
      pre_tokenizer,
      post_processor: null,
      decoder,
      model: { type: "Unigram", unk_id: 0, vocab: rows.map(({ token, score }) => [token, score]) },
    },
  };
}
