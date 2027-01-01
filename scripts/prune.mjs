/** Shrinks a Model2Vec model with a Unigram tokenizer to Latin script and 8 bits. */

const LATIN = /^[▁\p{Script=Latin}\p{Script=Common}\p{M}]+$/u;

/**
 * Keeps the `keep` most frequent Latin tokens and all single characters.
 * The result is the tokenizer and a binary of one float scale per row followed
 * by the rows as signed bytes.
 */
export function prune(tokenizer, embeddings, dim, keep) {
  const { vocab, unk_id: unk } = tokenizer.model;
  const latin = vocab
    .map(([token, score], id) => ({ token, score, id }))
    .filter(({ token, id }) => id !== unk && LATIN.test(token))
    .sort((a, b) => b.score - a.score);
  const single = ({ token }) => [...token.replace(/^▁/, "")].length <= 1;
  const chosen = latin.filter((entry, rank) => rank < keep || single(entry));
  const rows = [{ token: vocab[unk][0], score: vocab[unk][1], id: unk }, ...chosen];

  const scales = new Float32Array(rows.length);
  const values = new Int8Array(rows.length * dim);
  rows.forEach(({ id }, row) => {
    const source = embeddings.subarray(id * dim, (id + 1) * dim);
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
