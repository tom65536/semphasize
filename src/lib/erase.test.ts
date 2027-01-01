import { describe, expect, it } from "vitest";
import { analyze, isErased } from "./erase";
import type { Span } from "./layers";
import { createMatcher } from "./matcher";
import { createProfile, type Profile } from "./profiles";
import { countAlerts } from "./stats";

const literal = (id: string, term: string, extra: Partial<Profile> = {}) =>
  createProfile(id, { terms: [term], ...extra });

function run(texts: string[], profiles: Profile[], spans: Span[][] = texts.map(() => [])) {
  return analyze(texts, createMatcher(profiles, "en"), { spans, complete: true }, profiles);
}
const marked = (result: ReturnType<typeof run>, texts: string[]) =>
  result.spans.map((list, i) =>
    list.map((s) => `${s.profileId}:${texts[i]!.slice(s.start, s.end)}`),
  );

describe("eraser", () => {
  it("treats partial overlaps as erased, but not neighbors", () => {
    expect(isErased({ start: 0, end: 5 }, [{ start: 4, end: 9 }])).toBe(true);
    expect(isErased({ start: 0, end: 5 }, [{ start: 5, end: 9 }])).toBe(false);
  });

  it("removes the hit, its count and its alert, whatever the priority", () => {
    const texts = ["New York is not York."];
    const profiles = [
      literal("a", "york", { alert: "hit", priority: 0 }),
      literal("e", "new (0w) york", { eraser: true, priority: 1 }),
    ];
    const result = run(texts, profiles);
    expect(marked(result, texts)).toEqual([["a:York"]]);
    expect(result.counts).toEqual({ a: 1, e: 1 });

    const all = run(["New York."], profiles);
    expect(all.counts.a).toBe(0);
    expect(countAlerts(all.counts, profiles)).toBe(0);
  });

  it("drops a whole hit of several words if one of them is erased", () => {
    const texts = ["red apple pie"];
    const result = run(texts, [
      literal("a", "red (0w) apple"),
      literal("e", "apple", { eraser: true }),
    ]);
    expect(marked(result, texts)).toEqual([[]]);
    expect(result.counts.a).toBe(0);
  });

  it("holds back counts and alerts while a semantic eraser is still at work", () => {
    const profiles = [
      literal("a", "car", { alert: "hit" }),
      literal("b", "boat", { alert: "noHit" }),
      literal("e", "vehicles", { eraser: true, mode: "semantic" }),
    ];
    const semantic = { spans: [[]], complete: false };
    const result = analyze(["a car"], createMatcher(profiles, "en"), semantic, profiles);
    expect(result.spans[0]).toHaveLength(1);
    expect(result.counts).toEqual({ b: 0 });
    expect(countAlerts(result.counts, profiles)).toBe(1);
  });

  it("works between literal and semantic profiles in both directions", () => {
    const texts = ["The car is fast. The cat sleeps."];
    const sentence = (profileId: string, start: number, end: number): Span => ({
      start,
      end,
      layer: "semantic",
      profileId,
      priority: 0,
    });

    const byMeaning = run(
      texts,
      [literal("a", "car, cat"), literal("e", "vehicles", { eraser: true, mode: "semantic" })],
      [[sentence("e", 0, 16)]],
    );
    expect(marked(byMeaning, texts)).toEqual([["a:cat"]]);
    expect(byMeaning.counts).toEqual({ a: 1, e: 1 });

    const byTerm = run(
      texts,
      [literal("s", "animals", { mode: "semantic" }), literal("e", "cat", { eraser: true })],
      [[sentence("s", 0, 16), sentence("s", 17, 32)]],
    );
    expect(byTerm.spans[0]!.map((s) => s.start)).toEqual([0]);
    expect(byTerm.counts.s).toBe(1);
  });
});
