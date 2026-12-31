import { isRecord } from "./profiles";

export const PROTOCOL_VERSION = 1;

export type ContentRequest = { protocolVersion: 1; type: "getStats" };
export type BadgeRequest = { protocolVersion: 1; type: "badge"; alerts: number };

export interface Stats {
  counts: Record<string, number>;
  scanMs: number;
}

export function isContentRequest(value: unknown): value is ContentRequest {
  return isRecord(value) && value.protocolVersion === PROTOCOL_VERSION && value.type === "getStats";
}

export function isBadgeRequest(value: unknown): value is BadgeRequest {
  return (
    isRecord(value) &&
    value.protocolVersion === PROTOCOL_VERSION &&
    value.type === "badge" &&
    Number.isInteger(value.alerts)
  );
}
