import {
  createProfile,
  DEFAULT_THRESHOLD,
  isRecord,
  parseProfile,
  sortByPriority,
  type Profile,
} from "./profiles";
import { termToQuery } from "./query/migrate";

export const STORAGE_KEY = "semphasize";
export const SCHEMA_VERSION = 6;

/** The part of `browser.storage.local` that is used here. */
export interface StorageArea {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

/** Keyword extraction is a setting of its own, not part of a profile. */
export interface KeywordSettings {
  enabled: boolean;
  bold: boolean;
  caps: boolean;
}

export const DEFAULT_KEYWORDS: KeywordSettings = { enabled: false, bold: true, caps: false };

export interface StoredData {
  schemaVersion: number;
  profiles: Profile[];
  keywords: KeywordSettings;
}

/** `migrations[n]` turns data of version n into version n + 1. */
const migrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {
  // Version 0: unversioned data, a bare list of profiles.
  0: (data) => ({ ...data, schemaVersion: 1 }),
  // Version 2 added `alert`.
  1: (data) => ({
    ...data,
    schemaVersion: 2,
    profiles: Array.isArray(data.profiles)
      ? data.profiles.map((profile: unknown) =>
          isRecord(profile) ? { alert: "off", ...profile } : profile,
        )
      : data.profiles,
  }),
  // Version 3: every term is a query.
  2: (data) => ({
    ...data,
    schemaVersion: 3,
    profiles: Array.isArray(data.profiles)
      ? data.profiles.map((profile: unknown) =>
          isRecord(profile) && Array.isArray(profile.terms)
            ? {
                ...profile,
                terms: profile.terms.map((term: unknown) =>
                  typeof term === "string" ? termToQuery(term) : term,
                ),
              }
            : profile,
        )
      : data.profiles,
  }),
  // Version 4 added the keyword settings.
  // Semantic mode did not exist yet, so the old default threshold moves to the new one.
  3: (data) => ({
    ...data,
    schemaVersion: 4,
    keywords: { ...DEFAULT_KEYWORDS },
    profiles: Array.isArray(data.profiles)
      ? data.profiles.map((profile: unknown) =>
          isRecord(profile) && profile.threshold === 0.55
            ? { ...profile, threshold: DEFAULT_THRESHOLD }
            : profile,
        )
      : data.profiles,
  }),
  // Version 5 added eraser profiles.
  4: (data) => ({
    ...data,
    schemaVersion: 5,
    profiles: Array.isArray(data.profiles)
      ? data.profiles.map((profile: unknown) =>
          isRecord(profile) ? { eraser: false, ...profile } : profile,
        )
      : data.profiles,
  }),
  // Version 6 added the category method of semantic profiles.
  5: (data) => ({
    ...data,
    schemaVersion: 6,
    profiles: Array.isArray(data.profiles)
      ? data.profiles.map((profile: unknown) =>
          isRecord(profile) ? { method: "similarity", ...profile } : profile,
        )
      : data.profiles,
  }),
};

function parseKeywords(raw: unknown): KeywordSettings {
  const flag = (key: keyof KeywordSettings): boolean => {
    const value = isRecord(raw) ? raw[key] : undefined;
    return typeof value === "boolean" ? value : DEFAULT_KEYWORDS[key];
  };
  return { enabled: flag("enabled"), bold: flag("bold"), caps: flag("caps") };
}

/** Applies all migrations; the result may still be invalid. */
export function upgrade(data: Record<string, unknown>): Record<string, unknown> {
  let current = data;
  let version = current.schemaVersion;
  while (typeof version === "number" && version < SCHEMA_VERSION) {
    const step = migrations[version];
    if (!step) break;
    current = step(current);
    version = current.schemaVersion;
  }
  return current;
}

export function defaultData(): StoredData {
  return {
    schemaVersion: SCHEMA_VERSION,
    profiles: [createProfile("seed", { terms: ["Semphasize"] })],
    keywords: { ...DEFAULT_KEYWORDS },
  };
}

export function migrate(raw: unknown): StoredData {
  const input = Array.isArray(raw) ? { schemaVersion: 0, profiles: raw } : raw;
  if (!isRecord(input)) return defaultData();
  const data = upgrade(input);
  if (data.schemaVersion !== SCHEMA_VERSION || !Array.isArray(data.profiles)) return defaultData();

  const profiles = data.profiles.map(parseProfile).filter((profile) => profile !== null);
  // Keep an intentionally empty list, but fall back if every entry is broken.
  if (profiles.length === 0 && data.profiles.length > 0) return defaultData();
  return {
    schemaVersion: SCHEMA_VERSION,
    profiles: sortByPriority(profiles),
    keywords: parseKeywords(data.keywords),
  };
}

export async function loadData(area: StorageArea): Promise<StoredData> {
  try {
    const stored = await area.get(STORAGE_KEY);
    return migrate(stored[STORAGE_KEY]);
  } catch {
    return defaultData();
  }
}

async function save(area: StorageArea, change: Partial<StoredData>): Promise<void> {
  const data: StoredData = { ...(await loadData(area)), ...change };
  await area.set({ [STORAGE_KEY]: data });
}

export async function saveProfiles(area: StorageArea, profiles: readonly Profile[]): Promise<void> {
  await save(area, { profiles: sortByPriority(profiles) });
}

export async function saveKeywords(area: StorageArea, keywords: KeywordSettings): Promise<void> {
  await save(area, { keywords });
}

/** Writes the seed profile on first install, never overwrites existing data. */
export async function seedIfEmpty(area: StorageArea): Promise<void> {
  const stored = await area.get(STORAGE_KEY);
  if (stored[STORAGE_KEY] === undefined) await area.set({ [STORAGE_KEY]: defaultData() });
}
