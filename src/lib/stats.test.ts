import { describe, expect, it } from "vitest";
import { createMatcher } from "./matcher";
import { createProfile } from "./profiles";
import { countAlerts, countHits } from "./stats";

describe("hit statistics", () => {
  const profiles = [
    createProfile("a", { terms: ["data"], alert: "hit" }),
    createProfile("b", { terms: ["big data"], priority: 1, alert: "noHit" }),
  ];
  const match = createMatcher(profiles, "en");

  it("counts overlapping profiles independently", () => {
    expect(countHits(["big data", "data"], match, profiles)).toEqual({ a: 2, b: 1 });
  });

  it("counts fulfilled alerts", () => {
    expect(countAlerts({ a: 1, b: 0 }, profiles)).toBe(2);
    expect(countAlerts({ a: 0, b: 1 }, profiles)).toBe(0);
  });
});
