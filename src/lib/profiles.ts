export type ProfileMode = "literal" | "semantic";
/** How a semantic profile finds hits: similar sentences, or passages of a category. */
export type SemanticMethod = "similarity" | "category";
export type ProfileAlert = "off" | "hit" | "noHit";

export interface Profile {
  id: string;
  /** `#rrggbb` */
  color: string;
  /** Marks nothing and takes away the hits of other profiles that it overlaps. */
  eraser: boolean;
  terms: string[];
  mode: ProfileMode;
  /** Only used by `semantic` profiles. */
  method: SemanticMethod;
  stemming: boolean;
  caseSensitive: boolean;
  /** Cosine threshold, only used by `semantic` profiles. */
  threshold: number;
  enabled: boolean;
  /** Lower number wins when matches overlap. */
  priority: number;
  /** Show a badge on the toolbar icon if the page has a hit, or has none. */
  alert: ProfileAlert;
}

export const DEFAULT_THRESHOLD = 0.45;
/** Categories are scored by another model with its own scale. */
export const DEFAULT_CATEGORY_THRESHOLD = 0.5;
export const MIN_THRESHOLD = 0.3;
export const MAX_THRESHOLD = 0.9;
export const COLOR_PRESETS = ["#e8590c", "#1971c2", "#2f9e44", "#c2255c", "#7048e8", "#f08c00"];

export function createProfile(id: string, overrides: Partial<Omit<Profile, "id">> = {}): Profile {
  return {
    id,
    color: "#e8590c",
    eraser: false,
    terms: [],
    mode: "literal",
    method: "similarity",
    stemming: false,
    caseSensitive: false,
    threshold: DEFAULT_THRESHOLD,
    enabled: true,
    priority: 0,
    alert: "off",
    ...overrides,
  };
}

export function normalizeTerms(terms: readonly string[]): string[] {
  const trimmed = terms.map((term) => term.trim().replace(/\s+/g, " "));
  return [...new Set(trimmed.filter((term) => term.length > 0))];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Returns a clean profile, or `null` if the value is not a valid profile. */
export function parseProfile(value: unknown): Profile | null {
  if (!isRecord(value)) return null;
  const {
    id,
    color,
    eraser,
    terms,
    mode,
    method,
    stemming,
    caseSensitive,
    threshold,
    enabled,
    priority,
    alert,
  } = value;
  if (typeof id !== "string" || !/^[\w-]{1,64}$/.test(id)) return null;
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return null;
  if (typeof eraser !== "boolean") return null;
  if (!Array.isArray(terms) || !terms.every((term) => typeof term === "string")) return null;
  if (mode !== "literal" && mode !== "semantic") return null;
  if (method !== "similarity" && method !== "category") return null;
  if (typeof stemming !== "boolean" || typeof caseSensitive !== "boolean") return null;
  if (typeof threshold !== "number" || !(threshold >= MIN_THRESHOLD && threshold <= MAX_THRESHOLD))
    return null;
  if (typeof enabled !== "boolean") return null;
  if (typeof priority !== "number" || !Number.isFinite(priority)) return null;
  if (alert !== "off" && alert !== "hit" && alert !== "noHit") return null;
  return {
    id,
    color,
    eraser,
    terms: normalizeTerms(terms),
    mode,
    method,
    stemming,
    caseSensitive,
    threshold,
    enabled,
    priority,
    alert,
  };
}

/** Sorts by priority and renumbers to 0..n-1. */
export function sortByPriority(profiles: readonly Profile[]): Profile[] {
  return [...profiles]
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id))
    .map((profile, index) => ({ ...profile, priority: index }));
}

/** Moves a profile one step up (-1) or down (+1) in priority order. */
export function moveProfile(profiles: readonly Profile[], id: string, step: -1 | 1): Profile[] {
  const sorted = sortByPriority(profiles);
  const from = sorted.findIndex((profile) => profile.id === id);
  const moved = sorted[from];
  const other = sorted[from + step];
  if (!moved || !other) return sorted;
  sorted[from] = other;
  sorted[from + step] = moved;
  return sorted.map((profile, index) => ({ ...profile, priority: index }));
}
