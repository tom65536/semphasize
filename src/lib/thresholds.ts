/**
 * Static embeddings have their own score scale. Maps the presets of a profile
 * (scale of the precise model: 0.55, 0.45, 0.35) to 0.35, 0.25 and 0.18, which
 * were chosen with the sentence pairs of the model check.
 */
export function staticThreshold(value: number): number {
  return 0.25 + (value - 0.45) * (value > 0.45 ? 1 : 0.7);
}

/**
 * Scores from which on a hit gets the full color: about the best related pairs
 * of the model check.
 */
export const STATIC_FULL_SCORE = 0.6;
export const PRECISE_FULL_SCORE = 0.7;
