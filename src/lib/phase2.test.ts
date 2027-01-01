import "fake-indexeddb/auto";
import { describe, expect, it, vi } from "vitest";
import type { ModelConfig } from "../models/config";
import { contrast, parseColor, readableBackground } from "./color";
import { chunkText } from "./embedder";
import { Engine, type Model } from "./engine";
import { toLevel, toPieces } from "./layers";
import { IntegrityError, loadModelFiles } from "./model-store";
import { isEngineRequest, type EngineRequest } from "./protocol";
import { candidates, extractKeywords } from "./rake";
import { cosine, meanPool, normalize } from "./similarity";
import { toHex, VectorCache } from "./vector-cache";

describe("similarity and chunks", () => {
  it("normalizes, compares and pools vectors", () => {
    const a = normalize(new Float32Array([3, 4]));
    expect(cosine(a, a)).toBeCloseTo(1);
    // Two tokens, the second one is padding.
    const pooled = meanPool(new Float32Array([1, 0, 0, 1]), [1, 0], 0, 2, 2);
    expect([...pooled]).toEqual([1, 0]);
  });

  it("cuts paragraphs into sentences and drops short ones", () => {
    const text = "  This is the first long sentence. Short. And this is the second\none. ";
    const chunks = chunkText(text);
    expect(chunks.map((chunk) => chunk.text)).toEqual([
      "This is the first long sentence.",
      "And this is the second one.",
    ]);
    expect(text.slice(chunks[0]!.start, chunks[0]!.end)).toBe("This is the first long sentence.");
  });

  it("splits very long sentences between words", () => {
    const chunks = chunkText("word ".repeat(150));
    expect(chunks.map((chunk) => chunk.text.split(" ").length)).toEqual([70, 70, 10]);
  });
});

describe("vector cache", () => {
  const vector = () => new Float32Array(100);

  it("returns stored vectors", async () => {
    const cache = new VectorCache(10_000, "hit");
    await cache.set([{ key: "a", vector: new Float32Array([1, 2]) }]);
    const [hit, miss] = await cache.get(["a", "b"]);
    expect(hit).toEqual(new Float32Array([1, 2]));
    expect(miss).toBeUndefined();
  });

  it("evicts the least recently used entry", async () => {
    const cache = new VectorCache(1000, "lru");
    await cache.set([{ key: "a", vector: vector() }]);
    await cache.set([{ key: "b", vector: vector() }]);
    await cache.get(["a"]);
    await cache.set([{ key: "c", vector: vector() }]);
    expect((await cache.get(["a", "b", "c"])).map(Boolean)).toEqual([true, false, true]);
  });
});

describe("model download", () => {
  const sha = async (text: string) =>
    toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  const config = async (hash?: string): Promise<ModelConfig> => {
    const file = async (path: string) => ({ path, bytes: 2, sha256: hash ?? (await sha("{}")) });
    return {
      id: "m",
      baseUrl: "https://example.test/",
      model: await file("m"),
      tokenizer: await file("t"),
      tokenizerConfig: await file("c"),
      maxTokens: 8,
      padId: 0,
    };
  };
  const storage = () => {
    const stored = new Map<string, Response>();
    return {
      stored,
      fetch: vi.fn(async () => new Response("{}")),
      cache: {
        match: async (url: RequestInfo | URL) => stored.get(String(url))?.clone(),
        put: async (url: RequestInfo | URL, response: Response) =>
          void stored.set(String(url), response),
      },
    };
  };

  it("downloads once and reports progress", async () => {
    const target = storage();
    const progress: number[] = [];
    await loadModelFiles(await config(), target, (value) => progress.push(value));
    await loadModelFiles(await config(), target, () => undefined);
    expect(target.fetch).toHaveBeenCalledTimes(3);
    expect(progress.at(-1)).toBe(1);
  });

  it("rejects and does not store unexpected content", async () => {
    const target = storage();
    await expect(
      loadModelFiles(await config("0".repeat(64)), target, () => undefined),
    ).rejects.toThrow(IntegrityError);
    expect(target.stored.size).toBe(0);
  });
});

describe("protocol", () => {
  const base = { protocolVersion: 1, target: "background" };

  it("accepts known messages and discards unknown shapes", () => {
    const search = { ...base, type: "search", chunks: ["x"], profiles: [] };
    expect(isEngineRequest(search)).toBe(true);
    expect(isEngineRequest({ ...base, type: "ensureModel" })).toBe(true);
    for (const broken of [
      null,
      "search",
      { ...base, type: "delete" },
      { ...base, protocolVersion: 2, type: "ensureModel" },
      { ...base, target: "page", type: "ensureModel" },
      { ...search, chunks: [1] },
      { ...search, chunks: Array(257).fill("x") },
      { ...search, profiles: [{ id: "a" }] },
    ]) {
      expect(isEngineRequest(broken)).toBe(false);
    }
  });
});

describe("engine", () => {
  const vectorFor = (text: string) =>
    normalize(new Float32Array([/car|auto/.test(text) ? 1 : 0, /cat/.test(text) ? 1 : 0, 0.1]));
  const embed = vi.fn(async (texts: string[]) => texts.map(vectorFor));
  const model: Model = { embed };
  const search: EngineRequest = {
    protocolVersion: 1,
    target: "background",
    type: "search",
    profiles: [{ id: "p", phrases: ["cat", "car"], threshold: 0.55 }],
    chunks: ["an auto drives", "the weather is fine"],
  };

  it("loads the model on the first search and caches embeddings", async () => {
    const load = vi.fn(async () => model);
    const engine = new Engine({
      modelId: "m",
      fullScore: 1,
      load,
      cache: new VectorCache(10_000, "engine"),
      removeModel: async () => undefined,
    });
    expect((await engine.handle(search)).status).toBe("downloading");
    await vi.waitFor(() => expect(engine.ensureModel().status).toBe("ready"));
    const reply = await engine.handle(search);
    expect(reply.matches).toMatchObject([{ chunkIndex: 0, profileId: "p", termId: 1 }]);
    const { score, strength } = reply.matches![0]!;
    expect(strength).toBeCloseTo((score - 0.55) / 0.45);
    const calls = embed.mock.calls.length;
    await engine.handle(search);
    expect(embed.mock.calls.length).toBe(calls);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("does not retry a failed download on every search", async () => {
    const load = vi.fn(async () => Promise.reject(new Error("offline")));
    const engine = new Engine({
      modelId: "m",
      fullScore: 1,
      load,
      cache: new VectorCache(10_000, "failing"),
      removeModel: async () => undefined,
    });
    await engine.handle(search);
    await vi.waitFor(async () => expect((await engine.handle(search)).status).toBe("error"));
    await engine.handle(search);
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("layers and colors", () => {
  it("splits overlapping layers into pieces", () => {
    const pieces = toPieces([
      { start: 0, end: 10, layer: "semantic", profileId: "s", priority: 0 },
      { start: 3, end: 6, layer: "literal", profileId: "l", priority: 1 },
    ]);
    expect(
      pieces.map((p) => [p.start, p.end, p.literal?.profileId, p.semantic?.profileId]),
    ).toEqual([
      [0, 3, undefined, "s"],
      [3, 6, "l", "s"],
      [6, 10, undefined, "s"],
    ]);
  });

  it("keeps text readable on every profile color", () => {
    for (const text of ["rgb(0, 0, 0)", "rgb(255, 255, 255)", "rgb(90, 90, 90)", "#e8e8e8"]) {
      for (const color of ["#e8590c", "#1971c2", "#2f9e44", "#000000", "#ffffff"]) {
        const background = readableBackground(color, text);
        expect(contrast(parseColor(text)!, parseColor(background)!)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

describe("RAKE", () => {
  it("builds candidates between stop words and punctuation", () => {
    expect(candidates("The neural network is a model, and data.", "en")).toEqual([
      ["neural", "network"],
      ["model"],
      ["data"],
    ]);
    expect(candidates("Das neuronale Netz ist ein Modell für Daten.", "de")).toEqual([
      ["neuronale", "netz"],
      ["modell"],
      ["daten"],
    ]);
  });

  it("ranks longer repeated phrases first", () => {
    const en = ["Neural networks, and data.", "The neural networks of data."];
    expect(extractKeywords(en, "en").map((k) => k.text)).toEqual(["neural networks", "data"]);
    const de = ["Erneuerbare Energien wachsen.", "Erneuerbare Energien sind billig. Strom, Strom."];
    expect(extractKeywords(de, "de").map((k) => k.text)).toContain("strom");
  });
});

describe("intensity", () => {
  it("maps strength to four levels", () => {
    expect([0, 0.24, 0.25, 0.6, 0.99, 1].map(toLevel)).toEqual([0, 0, 1, 2, 3, 3]);
  });

  it("gets stronger with the level and stays readable", () => {
    const text = parseColor("rgb(20, 20, 20)")!;
    const ratios = [0.3, 0.53, 0.77, 1].map((intensity) =>
      contrast(text, parseColor(readableBackground("#1971c2", "rgb(20, 20, 20)", intensity))!),
    );
    expect([...ratios].sort((a, b) => b - a)).toEqual(ratios);
    expect(new Set(ratios).size).toBe(4);
    expect(ratios[3]).toBeGreaterThanOrEqual(4.5);
  });
});
