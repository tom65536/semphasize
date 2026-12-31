import { describe, expect, it } from "vitest";
import { createProfile } from "./profiles";
import { countAlerts } from "./stats";

describe("hit statistics", () => {
  const profiles = [
    createProfile("a", { terms: ["data"], alert: "hit" }),
    createProfile("b", { terms: ["big data"], priority: 1, alert: "noHit" }),
  ];
  it("counts fulfilled alerts", () => {
    expect(countAlerts({ a: 1, b: 0 }, profiles)).toBe(2);
    expect(countAlerts({ a: 0, b: 1 }, profiles)).toBe(0);
  });
});
