import type { Match } from "./matcher";
import type { Profile } from "./profiles";

/** Counts all hits per profile, including those hidden by a higher priority. */
export function countHits(
  texts: readonly string[],
  match: (text: string) => Match[],
  profiles: readonly Profile[],
): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const profile of profiles) counts[profile.id] = 0;
  for (const text of texts) {
    for (const hit of match(text)) counts[hit.profileId] = (counts[hit.profileId] ?? 0) + 1;
  }
  return counts;
}

/** Number of profiles whose alert condition is met. */
export function countAlerts(
  counts: Readonly<Record<string, number>>,
  profiles: readonly Profile[],
): number {
  return profiles.filter((profile) => {
    if (!profile.enabled || profile.mode !== "literal" || profile.terms.length === 0) return false;
    const hits = counts[profile.id] ?? 0;
    return (profile.alert === "hit" && hits > 0) || (profile.alert === "noHit" && hits === 0);
  }).length;
}
