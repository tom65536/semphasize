import type { Profile } from "./profiles";

/** Number of profiles whose alert condition is met. */
export function countAlerts(
  counts: Readonly<Record<string, number>>,
  profiles: readonly Profile[],
): number {
  return profiles.filter((profile) => {
    if (!profile.enabled || profile.terms.length === 0) return false;
    const hits = counts[profile.id];
    // Semantic hits are unknown until the model has seen the whole page.
    if (hits === undefined && profile.mode === "semantic") return false;
    return (profile.alert === "hit" && !!hits) || (profile.alert === "noHit" && !hits);
  }).length;
}
