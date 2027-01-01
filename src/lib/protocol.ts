import { isRecord } from "./profiles";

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
}

export type EngineRequest = {
  protocolVersion: 1;
  target: "background" | "offscreen";
  /** The slower, more accurate model instead of the static embeddings. */
  precise?: boolean;
} & (
  | { type: "ensureModel" }
  | { type: "modelStatus" }
  | { type: "clearCache" }
  | { type: "search"; profiles: SemanticProfile[]; chunks: string[] }
);

export type ModelStatus =
  | { status: "idle" }
  | { status: "downloading"; progress: number }
  | { status: "ready" }
  | { status: "error"; message: string };

export type SearchReply = ModelStatus & { matches?: SemanticMatch[] };

export const MAX_CHUNKS = 256;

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

/** Fails closed: anything unexpected is not a request. */
export function isEngineRequest(value: unknown): value is EngineRequest {
  if (!isRecord(value) || value.protocolVersion !== 1) return false;
  if (value.target !== "background" && value.target !== "offscreen") return false;
  if (value.precise !== undefined && typeof value.precise !== "boolean") return false;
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
    default:
      return false;
  }
}
