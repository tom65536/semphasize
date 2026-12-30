import { isRecord } from "./profiles";

export const PROTOCOL_VERSION = 1;

export type ContentRequest = { protocolVersion: 1; type: "getStats" };

export interface Stats {
  counts: Record<string, number>;
  scanMs: number;
}

export function isContentRequest(value: unknown): value is ContentRequest {
  return isRecord(value) && value.protocolVersion === PROTOCOL_VERSION && value.type === "getStats";
}
