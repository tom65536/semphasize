import { isRecord, parseProfile, sortByPriority, type Profile } from "./profiles";
import { SCHEMA_VERSION, upgrade } from "./storage";

export const EXPORT_FORMAT = "semphasize-profiles";

export function exportProfiles(profiles: readonly Profile[]): string {
  const data = {
    format: EXPORT_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    profiles: sortByPriority(profiles),
  };
  return `${JSON.stringify(data, null, 2)}\n`;
}

/** Strict counterpart of `exportProfiles`: rejects the whole file if anything is wrong. */
export function importProfiles(text: string): Profile[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw) || raw.format !== EXPORT_FORMAT) return null;
  const data = upgrade(raw);
  if (data.schemaVersion !== SCHEMA_VERSION || !Array.isArray(data.profiles)) return null;
  const parsed = data.profiles.map(parseProfile);
  const profiles = parsed.filter((profile) => profile !== null);
  if (profiles.length !== parsed.length) return null;
  if (new Set(profiles.map((profile) => profile.id)).size !== profiles.length) return null;
  return sortByPriority(profiles);
}
