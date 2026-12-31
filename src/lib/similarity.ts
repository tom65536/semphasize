/** Scales a vector to length 1, in place. */
export function normalize(vector: Float32Array): Float32Array {
  let sum = 0;
  for (const value of vector) sum += value * value;
  const length = Math.sqrt(sum);
  if (length > 0) for (let i = 0; i < vector.length; i++) vector[i] = vector[i]! / length;
  return vector;
}

/** Cosine similarity of two normalized vectors. */
export function cosine(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i]! * b[i]!;
  return sum;
}

/** Mean of the token vectors that belong to the text, normalized. */
export function meanPool(
  hidden: Float32Array,
  mask: ArrayLike<number | bigint>,
  offset: number,
  length: number,
  size: number,
): Float32Array {
  const result = new Float32Array(size);
  let count = 0;
  for (let token = 0; token < length; token++) {
    if (Number(mask[offset * length + token]) === 0) continue;
    count++;
    const start = (offset * length + token) * size;
    for (let i = 0; i < size; i++) result[i] = result[i]! + hidden[start + i]!;
  }
  if (count > 0) for (let i = 0; i < size; i++) result[i] = result[i]! / count;
  return normalize(result);
}
