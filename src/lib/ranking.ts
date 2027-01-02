/** Ranking of the snippets for the sidebar (PLAN 3.1): BM25, rank fusion and MMR. */
import { cosine } from "./similarity";

/** 0: heading or main content, 1: other text, 2: navigation, side bar, footer. */
export type Structure = 0 | 1 | 2;

export interface RankProfile {
  id: string;
  mode: "literal" | "semantic";
  /** Query lines of a literal profile, phrases of a semantic one. */
  terms: string[];
}

export interface RankMatch {
  chunkIndex: number;
  profileId: string;
  /** The query line of a literal hit; one entry per hit. */
  term?: string;
  /** Cosine score of a semantic hit. */
  score?: number;
}

export interface RankInput {
  chunks: readonly string[];
  structure: readonly Structure[];
  profiles: readonly RankProfile[];
  matches: readonly RankMatch[];
}

export interface Candidates {
  profileId: string;
  /** Best first; `relevance` is the fused score divided by the best one. */
  candidates: { chunkIndex: number; relevance: number }[];
  /** Comparable between pages: 0 to 1. */
  overall: number;
}

export const MAX_CANDIDATES = 50;
const K1 = 1.2;
const B = 0.75;
const RRF_K = 60;
const LAMBDA = 0.7;
const OVERALL_SCORES = 5;

const words = (text: string): string[] => text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** BM25 of each candidate; `frequencies` counts the terms of each chunk with a hit. */
function bm25(
  frequencies: ReadonlyMap<number, ReadonlyMap<string, number>>,
  lengths: readonly number[],
  average: number,
): Map<number, number> {
  const documents = new Map<string, number>();
  for (const terms of frequencies.values()) {
    for (const term of terms.keys()) documents.set(term, (documents.get(term) ?? 0) + 1);
  }
  const result = new Map<number, number>();
  for (const [index, terms] of frequencies) {
    const norm = K1 * (1 - B + (B * lengths[index]!) / average);
    let sum = 0;
    for (const [term, count] of terms) {
      const n = documents.get(term)!;
      const idf = Math.log(1 + (lengths.length - n + 0.5) / (n + 0.5));
      sum += (idf * count * (K1 + 1)) / (count + norm);
    }
    result.set(index, sum);
  }
  return result;
}

/** Adds the reciprocal ranks of one list; equal values share a rank. */
function fuse(
  total: Map<number, number>,
  candidates: readonly number[],
  value: (index: number) => number,
): void {
  const sorted = [...candidates].sort((a, b) => value(b) - value(a));
  let rank = 0;
  sorted.forEach((index, position) => {
    if (position === 0 || value(index) !== value(sorted[position - 1]!)) rank = position + 1;
    total.set(index, (total.get(index) ?? 0) + 1 / (RRF_K + rank));
  });
}

function count(frequencies: Map<number, Map<string, number>>, index: number, term: string): void {
  const terms = frequencies.get(index) ?? new Map<string, number>();
  frequencies.set(index, terms.set(term, (terms.get(term) ?? 0) + 1));
}

/** The best chunks with a hit for every profile, before near duplicates are sorted out. */
export function rankCandidates({ chunks, structure, profiles, matches }: RankInput): Candidates[] {
  const tokens = chunks.map(words);
  const lengths = tokens.map((list) => list.length);
  const average = lengths.reduce((sum, length) => sum + length, 0) / (lengths.length || 1) || 1;

  return profiles.map(({ id, mode, terms }) => {
    const own = matches.filter((match) => match.profileId === id && match.chunkIndex in chunks);
    const candidates = [...new Set(own.map((match) => match.chunkIndex))];
    const frequencies = new Map<number, Map<string, number>>();
    const scores = new Map<number, number>();

    if (mode === "literal") {
      for (const { chunkIndex, term } of own) count(frequencies, chunkIndex, term ?? "");
    } else {
      for (const { chunkIndex, score = 0 } of own) {
        scores.set(chunkIndex, Math.max(score, scores.get(chunkIndex) ?? 0));
      }
      // The words of the phrases count over all sentences, not only the hits.
      const wanted = new Set(terms.flatMap(words));
      tokens.forEach((list, index) => {
        for (const word of list) if (wanted.has(word)) count(frequencies, index, word);
      });
    }

    const keyword = bm25(frequencies, lengths, average);
    const total = new Map<number, number>();
    if (mode === "semantic") fuse(total, candidates, (i) => scores.get(i)!);
    fuse(total, candidates, (i) => keyword.get(i) ?? 0);
    fuse(total, candidates, (i) => -(structure[i] ?? 1));

    const best = candidates
      .sort((a, b) => total.get(b)! - total.get(a)! || a - b)
      .slice(0, MAX_CANDIDATES);
    const top = best.length > 0 ? total.get(best[0]!)! : 1;

    let overall = 0;
    if (mode === "literal") {
      const hit = new Set(own.map((match) => match.term));
      overall = terms.filter((term) => hit.has(term)).length / (terms.length || 1);
    } else {
      const strongest = [...scores.values()].sort((a, b) => b - a).slice(0, OVERALL_SCORES);
      overall = strongest.reduce((sum, score) => sum + score, 0) / (strongest.length || 1);
    }

    return {
      profileId: id,
      candidates: best.map((i) => ({ chunkIndex: i, relevance: total.get(i)! / top })),
      overall: Math.max(0, Math.min(overall, 1)),
    };
  });
}

/**
 * Maximal Marginal Relevance: picks up to `topK` candidates that are relevant
 * and differ from those already picked. Returns their positions.
 */
export function diversify(
  relevance: readonly number[],
  vectors: readonly Float32Array[],
  topK: number,
): number[] {
  const picked: number[] = [];
  /** Highest similarity of each candidate to a picked one. */
  const closest = relevance.map(() => 0);
  const open = new Set(relevance.map((_, i) => i));
  while (picked.length < topK && open.size > 0) {
    let best = -1;
    let bestValue = -Infinity;
    for (const i of open) {
      const value = LAMBDA * relevance[i]! - (1 - LAMBDA) * closest[i]!;
      if (value > bestValue) [best, bestValue] = [i, value];
    }
    picked.push(best);
    open.delete(best);
    for (const i of open) closest[i] = Math.max(closest[i]!, cosine(vectors[i]!, vectors[best]!));
  }
  return picked;
}
