import { isRecord } from "./profiles";
import type { RankInput } from "./ranking";

export interface SemanticProfile {
  id: string;
  phrases: string[];
  threshold: number;
}

export interface SemanticMatch {
  chunkIndex: number;
  profileId: string;
  /** Index of the phrase that matched best. */
  termId: number;
  score: number;
  /** How far the score is above the threshold, from 0 to 1. */
  strength: number;
  /** Range within the chunk, if the hit is only a part of it. */
  start?: number;
  end?: number;
}

export type EngineRequest = {
  protocolVersion: 1;
  target: "background" | "offscreen";
  /** The slower, more accurate model instead of the static embeddings. */
  precise?: boolean;
  /** The model that finds passages of a category. */
  category?: boolean;
} & (
  | { type: "ensureModel" }
  | { type: "modelStatus" }
  | { type: "clearCache" }
  | { type: "search"; profiles: SemanticProfile[]; chunks: string[] }
  | ({ type: "rank"; topK: number } & RankInput)
);

export interface Snippet {
  chunkIndex: number;
  profileId: string;
  score: number;
}

export type ModelStatus =
  | { status: "idle" }
  | { status: "downloading"; progress: number }
  | { status: "ready" }
  | { status: "error"; message: string };

export type SearchReply = ModelStatus & {
  matches?: SemanticMatch[];
  snippets?: Snippet[];
  /** Overall relevance per profile id, 0 to 1. */
  overall?: Record<string, number>;
};

export const MAX_CHUNKS = 256;
/** Ranking needs all sentences of a page at once. */
export const MAX_RANK_CHUNKS = 5000;

const isStrings = (value: unknown, max: number): boolean =>
  Array.isArray(value) && value.length <= max && value.every((item) => typeof item === "string");

function isSemanticProfile(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    isStrings(value.phrases, 200) &&
    typeof value.threshold === "number"
  );
}

function isRankProfile(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.mode === "literal" || value.mode === "semantic") &&
    isStrings(value.terms, 200)
  );
}

function isRankMatch(value: unknown): boolean {
  return (
    isRecord(value) &&
    Number.isInteger(value.chunkIndex) &&
    typeof value.profileId === "string" &&
    (value.term === undefined || typeof value.term === "string") &&
    (value.score === undefined || typeof value.score === "number")
  );
}

/** Fails closed: anything unexpected is not a request. */
export function isEngineRequest(value: unknown): value is EngineRequest {
  if (!isRecord(value) || value.protocolVersion !== 1) return false;
  if (value.target !== "background" && value.target !== "offscreen") return false;
  if (value.precise !== undefined && typeof value.precise !== "boolean") return false;
  if (value.category !== undefined && typeof value.category !== "boolean") return false;
  switch (value.type) {
    case "ensureModel":
    case "modelStatus":
    case "clearCache":
      return true;
    case "search":
      return (
        Array.isArray(value.profiles) &&
        value.profiles.every(isSemanticProfile) &&
        isStrings(value.chunks, MAX_CHUNKS)
      );
    case "rank":
      return (
        isStrings(value.chunks, MAX_RANK_CHUNKS) &&
        Array.isArray(value.structure) &&
        value.structure.every((level) => level === 0 || level === 1 || level === 2) &&
        Array.isArray(value.profiles) &&
        value.profiles.every(isRankProfile) &&
        Array.isArray(value.matches) &&
        value.matches.every(isRankMatch) &&
        Number.isInteger(value.topK)
      );
    default:
      return false;
  }
}
