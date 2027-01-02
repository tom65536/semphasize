import { diversify, rankCandidates } from "./ranking";
import { cosine } from "./similarity";
import type { EngineRequest, ModelStatus, SearchReply, SemanticMatch, Snippet } from "./protocol";
import { cacheKey, type VectorCache } from "./vector-cache";

export const BATCH_SIZE = 8;

export interface Model {
  embed(texts: string[]): Promise<Float32Array[]>;
}

export interface EngineOptions {
  modelId: string;
  load(onProgress: (fraction: number) => void): Promise<Model>;
  cache: Pick<VectorCache, "get" | "set" | "clear">;
  removeModel(): Promise<void>;
  /** Profile thresholds are given on the scale of the precise model. */
  threshold?(value: number): number;
  /** Score of this model from which on a hit gets the full color. */
  fullScore: number;
}

/** Holds the only model instance and answers the requests of all tabs. */
export class Engine {
  private model: Model | undefined;
  private state: ModelStatus = { status: "idle" };
  private phrases = new Map<string, Float32Array>();
  /** Inference runs one request at a time. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly options: EngineOptions) {}

  /** Starts loading the model if necessary and reports how far it is. */
  ensureModel(): ModelStatus {
    if (this.state.status === "idle" || this.state.status === "error") {
      this.state = { status: "downloading", progress: 0 };
      void this.options
        .load((progress) => (this.state = { status: "downloading", progress }))
        .then((model) => {
          this.model = model;
          this.state = { status: "ready" };
        })
        .catch((error: unknown) => {
          this.state = { status: "error", message: String(error) };
        });
    }
    return this.state;
  }

  async handle(request: EngineRequest): Promise<SearchReply> {
    switch (request.type) {
      case "modelStatus":
        return this.state;
      case "ensureModel":
        return this.ensureModel();
      case "clearCache":
        await this.options.cache.clear();
        await this.options.removeModel();
        this.model = undefined;
        this.phrases.clear();
        return (this.state = { status: "idle" });
      case "search": {
        // A failed download is only retried on request, not by every page change.
        const state = this.state.status === "error" ? this.state : this.ensureModel();
        if (state.status !== "ready") return state;
        const run = this.queue.then(() => this.search(request));
        this.queue = run.catch(() => undefined);
        return { status: "ready", matches: await run };
      }
      case "rank": {
        const state = this.state.status === "error" ? this.state : this.ensureModel();
        if (state.status !== "ready") return state;
        const run = this.queue.then(() => this.rank(request));
        this.queue = run.catch(() => undefined);
        return run;
      }
    }
  }

  private async vectors(texts: string[]): Promise<Float32Array[]> {
    const { cache, modelId } = this.options;
    const keys = await Promise.all(texts.map((text) => cacheKey(modelId, text)));
    const known = await cache.get(keys);
    const missing = texts.map((_, i) => i).filter((i) => !known[i]);
    for (let from = 0; from < missing.length; from += BATCH_SIZE) {
      const batch = missing.slice(from, from + BATCH_SIZE);
      const vectors = await this.model!.embed(batch.map((i) => texts[i]!));
      batch.forEach((index, i) => (known[index] = vectors[i]!));
      await cache.set(batch.map((index, i) => ({ key: keys[index]!, vector: vectors[i]! })));
    }
    return known as Float32Array[];
  }

  /** Only the few best candidates are embedded, to sort out near duplicates. */
  private async rank(request: Extract<EngineRequest, { type: "rank" }>): Promise<SearchReply> {
    const snippets: Snippet[] = [];
    const overall: Record<string, number> = {};
    for (const { profileId, candidates, overall: value } of rankCandidates(request)) {
      overall[profileId] = value;
      if (candidates.length === 0) continue;
      const vectors = await this.model!.embed(candidates.map((c) => request.chunks[c.chunkIndex]!));
      const relevance = candidates.map((c) => c.relevance);
      for (const i of diversify(relevance, vectors, request.topK)) {
        const { chunkIndex, relevance: score } = candidates[i]!;
        snippets.push({ chunkIndex, profileId, score });
      }
    }
    return { status: "ready", snippets, overall };
  }

  private async search({
    profiles,
    chunks,
  }: Extract<EngineRequest, { type: "search" }>): Promise<SemanticMatch[]> {
    const wanted = [...new Set(profiles.flatMap((profile) => profile.phrases))].filter(
      (phrase) => !this.phrases.has(phrase),
    );
    if (wanted.length > 0) {
      const vectors = await this.model!.embed(wanted);
      wanted.forEach((phrase, i) => this.phrases.set(phrase, vectors[i]!));
    }

    const embedded = await this.vectors(chunks);
    const matches: SemanticMatch[] = [];
    embedded.forEach((vector, chunkIndex) => {
      for (const profile of profiles) {
        let best = -1;
        let termId = 0;
        profile.phrases.forEach((phrase, i) => {
          const score = cosine(vector, this.phrases.get(phrase)!);
          if (score > best) [best, termId] = [score, i];
        });
        const { threshold: map, fullScore } = this.options;
        const threshold = map?.(profile.threshold) ?? profile.threshold;
        if (best >= threshold) {
          const range = Math.max(fullScore - threshold, 0.01);
          const strength = Math.min((best - threshold) / range, 1);
          matches.push({ chunkIndex, profileId: profile.id, termId, score: best, strength });
        }
      }
    });
    return matches;
  }
}

/** Static embeddings answer at once, the precise model only when asked to. */
export function route(fast: Engine, precise: Engine) {
  return (request: EngineRequest): Promise<SearchReply> =>
    (request.precise || request.type === "clearCache" ? precise : fast).handle(request);
}
