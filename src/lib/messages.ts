import { isRecord } from "./profiles";

export const PROTOCOL_VERSION = 1;

export type ContentRequest =
  | { protocolVersion: 1; type: "getStats" | "refine" | "getSnippets" }
  /** Scrolls to the snippet with this index of the last answer. */
  | { protocolVersion: 1; type: "reveal"; index: number };
export type BadgeRequest = { protocolVersion: 1; type: "badge"; alerts: number };

/** Sent by a content script after every scan, for the sidebar. */
export type ScannedNotice = { protocolVersion: 1; type: "scanned" };

export interface PageSnippet {
  profileId: string;
  color: string;
  text: string;
}

export interface Snippets {
  profiles: { id: string; color: string; terms: string[]; overall: number }[];
  snippets: PageSnippet[];
}

export interface Stats {
  counts: Record<string, number>;
  scanMs: number;
  refine: "off" | "running" | "done" | "failed";
}

export function isContentRequest(value: unknown): value is ContentRequest {
  return (
    isRecord(value) &&
    value.protocolVersion === PROTOCOL_VERSION &&
    (value.type === "getStats" ||
      value.type === "refine" ||
      value.type === "getSnippets" ||
      (value.type === "reveal" && Number.isInteger(value.index)))
  );
}

export function isBadgeRequest(value: unknown): value is BadgeRequest {
  return (
    isRecord(value) &&
    value.protocolVersion === PROTOCOL_VERSION &&
    value.type === "badge" &&
    Number.isInteger(value.alerts)
  );
}
