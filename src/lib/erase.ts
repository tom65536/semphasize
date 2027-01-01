/** Eraser profiles (PLAN 2b): their hits take away the hits of other profiles. */
import type { Span } from "./layers";
import type { Matcher, SearchResult } from "./matcher";
import type { Profile } from "./profiles";

export interface Range {
  start: number;
  end: number;
}

/** Even a partial overlap erases. */
export function isErased(range: Range, erased: readonly Range[] = []): boolean {
  return erased.some((other) => range.start < other.end && other.start < range.end);
}

export interface SemanticFound {
  /** Semantic hits of each paragraph, erasers included. */
  spans: Span[][];
  /** Whether the model has seen the whole text. */
  complete: boolean;
}

export interface Analysis {
  /** What has to be marked: literal and semantic spans of each paragraph. */
  spans: Span[][];
  /** Hits per profile id; missing while a semantic count is still unknown. */
  counts: Record<string, number>;
}

/** Puts literal and semantic hits together and applies the erasers. */
export function analyze(
  paragraphs: readonly string[],
  matcher: Pick<Matcher, "search">,
  semantic: SemanticFound,
  profiles: readonly Profile[],
): Analysis {
  const erasers = new Set(profiles.filter((p) => p.eraser).map((p) => p.id));
  const literal: SearchResult = matcher.search(
    paragraphs,
    semantic.spans.map((spans) => spans.filter((span) => erasers.has(span.profileId!))),
  );

  const counts = { ...literal.counts };
  const found: Record<string, number> = {};
  const spans = paragraphs.map((_, i) => {
    const kept = (semantic.spans[i] ?? []).filter((span) => {
      const own = erasers.has(span.profileId!);
      if (!own && isErased(span, literal.erased[i])) return false;
      found[span.profileId!] = (found[span.profileId!] ?? 0) + 1;
      return !own;
    });
    return [
      ...literal.matches[i]!.map((match) => ({ ...match, layer: "literal" as const })),
      ...kept,
    ];
  });

  for (const { id, mode } of profiles) {
    if (mode !== "semantic") continue;
    const count = found[id] ?? 0;
    if (count > 0 || semantic.complete) counts[id] = count;
    else delete counts[id];
  }
  // A semantic eraser that is still at work may take away further hits,
  // so positive counts of others are not known yet (no premature alerts).
  const pending =
    !semantic.complete &&
    profiles.some((p) => p.eraser && p.enabled && p.mode === "semantic" && p.terms.length > 0);
  if (pending) {
    for (const id of Object.keys(counts)) {
      if (!erasers.has(id) && counts[id]! > 0) delete counts[id];
    }
  }
  return { spans, counts };
}
