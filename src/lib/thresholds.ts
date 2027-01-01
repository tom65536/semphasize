/**
 * Static embeddings have their own score scale. Maps a profile threshold (scale
 * of the precise model, default 0.45) to it; measured in the model check.
 */
export function staticThreshold(value: number): number {
  return value - 0.1;
}
