import { describe, expect, it } from "vitest";
import { diversify, rankCandidates, type RankInput, type Structure } from "./ranking";

const literal = (terms: string[]) => ({ id: "p", mode: "literal" as const, terms });
const hit = (chunkIndex: number, term: string) => ({ chunkIndex, profileId: "p", term });
const order = (input: Omit<RankInput, "structure"> & { structure?: Structure[] }) =>
  rankCandidates({ structure: input.chunks.map(() => 1), ...input })[0]!.candidates.map(
    (candidate) => candidate.chunkIndex,
  );

describe("rankCandidates", () => {
  it("prefers a rare term to a frequent one", () => {
    const chunks = ["common word here", "common word here", "common word here", "rare word here"];
    const matches = [hit(0, "common"), hit(1, "common"), hit(2, "common"), hit(3, "rare")];
    expect(order({ chunks, profiles: [literal(["common", "rare"])], matches })[0]).toBe(3);
  });

  it("prefers two different query lines to a repeated one", () => {
    const chunks = ["solar solar energy", "solar roof energy", "nothing to see"];
    const matches = [hit(0, "solar"), hit(0, "solar"), hit(1, "solar"), hit(1, "roof")];
    expect(order({ chunks, profiles: [literal(["solar", "roof"])], matches })[0]).toBe(1);
  });

  it("puts navigation behind the main content", () => {
    const chunks = ["solar panels", "solar panels"];
    const matches = [hit(0, "solar"), hit(1, "solar")];
    const profiles = [literal(["solar"])];
    expect(order({ chunks, profiles, matches, structure: [2, 0] })).toEqual([1, 0]);
  });

  it("combines the score and the words of a semantic profile", () => {
    const chunks = ["an automobile drove by", "the car drove by", "a tree stood there"];
    const profiles = [{ id: "p", mode: "semantic" as const, terms: ["car"] }];
    const matches = [
      { chunkIndex: 0, profileId: "p", score: 0.6 },
      { chunkIndex: 1, profileId: "p", score: 0.6 },
    ];
    expect(order({ chunks, profiles, matches })).toEqual([1, 0]);
    const [result] = rankCandidates({ chunks, structure: [1, 1, 1], profiles, matches });
    expect(result!.overall).toBeCloseTo(0.6);
  });

  it("reports the share of query lines with a hit", () => {
    const [result] = rankCandidates({
      chunks: ["solar panels"],
      structure: [1],
      profiles: [literal(["solar", "wind"])],
      matches: [hit(0, "solar")],
    });
    expect(result!.overall).toBe(0.5);
  });

  it("ranks 3000 sentences within 100 ms", () => {
    const chunks = Array.from({ length: 3000 }, (_, i) =>
      `sentence ${i} about solar energy and roofs `.repeat(3),
    );
    const matches = chunks.map((_, i) => hit(i, i % 2 ? "solar" : "roofs"));
    const started = performance.now();
    order({ chunks, profiles: [literal(["solar", "roofs"])], matches });
    expect(performance.now() - started).toBeLessThan(100);
  });
});

describe("diversify", () => {
  const vector = (...values: number[]) => Float32Array.from(values);

  it("takes another candidate before a near duplicate", () => {
    const vectors = [vector(1, 0), vector(1, 0), vector(0, 1)];
    expect(diversify([1, 0.99, 0.9], vectors, 2)).toEqual([0, 2]);
  });

  it("returns all candidates if there are fewer than asked for", () => {
    expect(diversify([1], [vector(1, 0)], 5)).toEqual([0]);
  });
});
