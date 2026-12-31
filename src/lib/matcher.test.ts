import { describe, expect, it } from "vitest";
import { createMatcher, detectLanguage, resolveOverlaps } from "./matcher";
import { createProfile } from "./profiles";

describe("matcher", () => {
  it("treats every term line as a query and skips broken ones", () => {
    const profiles = [createProfile("p", { terms: ["(broken", "data (w) base"] })];
    const { matches, counts } = createMatcher(profiles, "en").search(["data base", "data"]);
    expect(matches.map((list) => list.length)).toEqual([2, 0]);
    expect(counts).toEqual({ p: 1 });
  });

  it("searches across paragraphs", () => {
    const profiles = [createProfile("p", { terms: ["cats (1p) dogs"] })];
    const { matches } = createMatcher(profiles, "en").search(["cats", "dogs"]);
    expect(matches.map((list) => list.length)).toEqual([1, 1]);
  });

  it("ignores disabled and semantic profiles", () => {
    const profiles = [
      createProfile("a", { terms: ["x"], enabled: false }),
      createProfile("b", { terms: ["x"], mode: "semantic" }),
    ];
    expect(createMatcher(profiles, "en").search(["x"]).counts).toEqual({ a: 0, b: 0 });
  });

  it("detects the language", () => {
    expect([detectLanguage("de-AT"), detectLanguage(""), detectLanguage("fr")]).toEqual([
      "de",
      "en",
      "en",
    ]);
  });

  it("resolves overlaps by priority, not by position", () => {
    const profiles = [
      createProfile("low", { terms: ["/big-data/"], priority: 1 }),
      createProfile("high", { terms: ["data"], priority: 0 }),
    ];
    const { matches } = createMatcher(profiles, "en").search(["big-data"]);
    expect(resolveOverlaps(matches[0]!).map((m) => m.profileId)).toEqual(["high"]);
  });
});
