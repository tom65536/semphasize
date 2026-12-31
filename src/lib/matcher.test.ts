import { describe, expect, it } from "vitest";
import { createMatcher, detectLanguage, escapeRegExp, resolveOverlaps } from "./matcher";
import { createProfile, type Profile } from "./profiles";

function found(text: string, overrides: Partial<Profile>, language: "en" | "de" = "en"): string[] {
  const match = createMatcher([createProfile("p", overrides)], language);
  return match(text).map((m) => text.slice(m.start, m.end));
}

describe("matcher", () => {
  it("escapes regular expression input", () => {
    expect(new RegExp(escapeRegExp("a.b(c)*"), "u").test("a.b(c)*")).toBe(true);
    expect(found("C++ and Cxx, a.b and axb", { terms: ["C++", "a.b"] })).toEqual(["C++", "a.b"]);
  });

  it("matches on Unicode word boundaries", () => {
    expect(found("Öl, Ölfass, Kohl and öl.", { terms: ["öl"] })).toEqual(["Öl", "öl"]);
    expect(found("New\n  York", { terms: ["New York"] })).toEqual(["New\n  York"]);
  });

  it("respects case sensitivity", () => {
    expect(found("US and us", { terms: ["US"] })).toEqual(["US", "us"]);
    expect(found("US and us", { terms: ["US"], caseSensitive: true })).toEqual(["US"]);
  });

  it("stems English and German words", () => {
    expect(found("run, runs, running, runner", { terms: ["running"], stemming: true })).toEqual([
      "run",
      "runs",
      "running",
    ]);
    expect(found("Haus, Häuser, Hausbau", { terms: ["Haus"], stemming: true }, "de")).toEqual([
      "Haus",
      "Häuser",
    ]);
    expect(found("Search engines work", { terms: ["search engine"], stemming: true })).toEqual([
      "Search engines",
    ]);
  });

  it("combines stemming with case sensitivity", () => {
    expect(
      found("Apples apples", { terms: ["Apple"], stemming: true, caseSensitive: true }),
    ).toEqual(["Apples"]);
  });

  it("ignores disabled and semantic profiles", () => {
    expect(found("a", { terms: ["a"], enabled: false })).toEqual([]);
    expect(found("a", { terms: ["a"], mode: "semantic" })).toEqual([]);
  });

  it("detects the language", () => {
    expect([detectLanguage("de-AT"), detectLanguage(""), detectLanguage("fr")]).toEqual([
      "de",
      "en",
      "en",
    ]);
  });

  it("resolves overlaps by priority, not by position", () => {
    const match = createMatcher(
      [
        createProfile("low", { terms: ["big data"], priority: 1 }),
        createProfile("high", { terms: ["data"], priority: 0 }),
      ],
      "en",
    );
    expect(resolveOverlaps(match("big data")).map((m) => m.profileId)).toEqual(["high"]);
  });
});
