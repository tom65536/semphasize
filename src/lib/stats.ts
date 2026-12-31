import type { Profile } from "./profiles";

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
