/**
 * Static embeddings have their own score scale. Maps the presets of a profile
 * (scale of the precise model: 0.55, 0.45, 0.35) to 0.4, 0.25 and 0.18, which
 * were chosen with the sentence pairs of the model check.
 */
export function staticThreshold(value: number): number {
  return 0.25 + (value - 0.45) * (value > 0.45 ? 1.5 : 0.7);
}
