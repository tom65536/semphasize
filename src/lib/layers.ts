/** `entity` is a passage of a category; it looks like a semantic hit. */
export type Layer = "literal" | "semantic" | "entity" | "keyword";

export const LEVELS = 4;

export function toLevel(strength: number): number {
  return Math.max(0, Math.min(Math.floor(strength * LEVELS), LEVELS - 1));
}

export interface Span {
  start: number;
  end: number;
  layer: Layer;
  /** Not set for keywords. */
  profileId?: string;
  term?: string;
  priority: number;
  /** Color intensity of a semantic hit, 0 to LEVELS - 1. */
  level?: number;
  /** Cosine score of a semantic hit. */
  score?: number;
}

/** A stretch of text with the same marks on every layer. */
export interface Piece {
  start: number;
  end: number;
  literal?: Span;
  semantic?: Span;
  entity?: Span;
  keyword?: Span;
}

/** Within one layer the higher priority wins, then the earlier and longer span. */
function resolve(spans: readonly Span[]): Span[] {
  const ranked = [...spans].sort(
    (a, b) => a.priority - b.priority || a.start - b.start || b.end - a.end,
  );
  const accepted: Span[] = [];
  for (const span of ranked) {
    if (accepted.every((other) => span.end <= other.start || span.start >= other.end)) {
      accepted.push(span);
    }
  }
  return accepted;
}

/** Cuts overlapping layers into pieces that can each become one mark. */
export function toPieces(spans: readonly Span[]): Piece[] {
  const layers: Layer[] = ["literal", "semantic", "entity", "keyword"];
  const resolved = layers.flatMap((layer) => resolve(spans.filter((s) => s.layer === layer)));
  const cuts = [...new Set(resolved.flatMap((span) => [span.start, span.end]))].sort(
    (a, b) => a - b,
  );
  const pieces: Piece[] = [];
  for (let i = 0; i + 1 < cuts.length; i++) {
    const piece: Piece = { start: cuts[i]!, end: cuts[i + 1]! };
    for (const span of resolved) {
      if (span.start <= piece.start && span.end >= piece.end) piece[span.layer] = span;
    }
    // The narrower hit of a category counts where it lies inside a similar sentence.
    if (piece.entity) {
      piece.semantic = piece.entity;
      delete piece.entity;
    }
    if (piece.literal || piece.semantic || piece.keyword) pieces.push(piece);
  }
  return pieces;
}

/** Identifies the look of a piece. */
export function pieceKey(piece: Piece): string {
  return `${piece.literal?.profileId ?? ""}|${piece.semantic?.profileId ?? ""}:${piece.semantic?.level ?? ""}|${piece.keyword ? "k" : ""}`;
}
