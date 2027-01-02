import { chunkOffsets, chunkText, type Chunk } from "../lib/embedder";
import { toLevel, type Span } from "../lib/layers";
import type { Profile } from "../lib/profiles";
import type { SearchReply, SemanticMatch, SemanticProfile } from "../lib/protocol";

/** Chunks per request: small enough for first highlights to appear early. */
const FAST_SIZE = 256;
const PRECISE_SIZE = 32;
/** The static model is ready almost at once, a download takes longer. */
const FAST_RETRY_MS = 200;
/** Categories take about 0.2 s per sentence, so hits appear in small steps. */
const CATEGORY_SIZE = 8;
/** Names also stand in short blocks, such as table cells. */
const CATEGORY_MIN_LENGTH = 3;
const PRECISE_RETRY_MS = 2000;

export interface SemanticResult {
  /** Spans of each paragraph. */
  spans: Span[][];
  complete: boolean;
}

export type RefineState = "off" | "running" | "done" | "failed";

/** Sends the sentences of the page to the engine and remembers the answers. */
export class SemanticSearch {
  private profiles: SemanticProfile[] = [];
  private priority = new Map<string, number>();
  private categories: SemanticProfile[] = [];
  /** Passages of categories, by sentence. */
  private entities = new Map<string, SemanticMatch[]>();
  private missingEntities: string[] = [];
  private categoryBusy = false;
  private categoryFailed = false;
  /** Results of the static embeddings; replaced by precise ones on request. */
  private fast = new Map<string, SemanticMatch[]>();
  private precise = new Map<string, SemanticMatch[]>();
  private missing: string[] = [];
  private unrefined: string[] = [];
  private refining = false;
  private busy = false;
  private failed = false;
  private version = 0;

  constructor(
    private readonly send: (message: object) => Promise<unknown>,
    private readonly changed: () => void,
  ) {}

  configure(profiles: readonly Profile[]): void {
    const semantic = profiles.filter(
      (profile) => profile.enabled && profile.mode === "semantic" && profile.terms.length > 0,
    );
    const request = ({ id, terms, threshold }: Profile) => ({ id, phrases: terms, threshold });
    this.profiles = semantic.filter((p) => p.method === "similarity").map(request);
    this.categories = semantic.filter((p) => p.method === "category").map(request);
    this.entities.clear();
    this.missingEntities = [];
    this.categoryBusy = false;
    this.categoryFailed = false;
    this.priority = new Map(semantic.map((profile) => [profile.id, profile.priority]));
    this.fast.clear();
    this.precise.clear();
    this.missing = [];
    this.unrefined = [];
    this.refining = false;
    this.busy = false;
    this.failed = false;
    this.version++;
  }

  get state(): RefineState {
    if (!this.refining) return "off";
    if (this.failed) return "failed";
    return this.unrefined.length === 0 && this.missing.length === 0 ? "done" : "running";
  }

  /** Revises the hits of this page with the precise model. */
  async refine(): Promise<void> {
    if (this.profiles.length === 0) return;
    this.refining = true;
    this.failed = false;
    // Also retries a download that failed before.
    await this.send({
      protocolVersion: 1,
      target: "background",
      precise: true,
      type: "ensureModel",
    }).catch((error: unknown) => console.error(error));
    this.changed();
  }

  /** Marks what is known already and notes what has to be asked for. */
  search(paragraphs: readonly string[]): SemanticResult {
    const missing = new Set<string>();
    const unrefined = new Set<string>();
    const missingEntities = new Set<string>();
    const spans = paragraphs.map((text) => [
      ...this.sentenceSpans(text, missing, unrefined),
      ...this.entitySpans(text, missingEntities),
    ]);
    this.missing = [...missing];
    this.unrefined = [...unrefined];
    this.missingEntities = [...missingEntities];
    return { spans, complete: missing.size === 0 && missingEntities.size === 0 };
  }

  private sentenceSpans(text: string, missing: Set<string>, unrefined: Set<string>): Span[] {
    if (this.profiles.length === 0) return [];
    return chunkText(text).flatMap((chunk: Chunk) => {
      if (this.refining && !this.precise.has(chunk.text)) unrefined.add(chunk.text);
      const matches = this.precise.get(chunk.text) ?? this.fast.get(chunk.text);
      if (!matches) {
        missing.add(chunk.text);
        return [];
      }
      return matches.map((match) =>
        this.span(match, this.profiles, "semantic", chunk.start, chunk.end),
      );
    });
  }

  private entitySpans(text: string, missing: Set<string>): Span[] {
    if (this.categories.length === 0) return [];
    return chunkText(text, CATEGORY_MIN_LENGTH).flatMap((chunk) => {
      const matches = this.entities.get(chunk.text);
      if (!matches) {
        missing.add(chunk.text);
        return [];
      }
      if (matches.length === 0) return [];
      const offsets = chunkOffsets(text, chunk);
      return matches.map((match) =>
        this.span(match, this.categories, "entity", offsets[match.start!]!, offsets[match.end!]!),
      );
    });
  }

  private span(
    match: SemanticMatch,
    profiles: SemanticProfile[],
    layer: "semantic" | "entity",
    start: number,
    end: number,
  ): Span {
    return {
      start,
      end,
      layer,
      profileId: match.profileId,
      term: profiles.find((p) => p.id === match.profileId)?.phrases[match.termId] ?? "",
      priority: this.priority.get(match.profileId) ?? 0,
      level: toLevel(match.strength),
      score: match.score,
    };
  }

  /** Asks for the next chunks, unless the tab is hidden. Unknown ones come first. */
  request(): void {
    this.requestEntities();
    if (this.busy || document.hidden) return;
    const precise = this.missing.length === 0;
    const chunks = precise
      ? this.unrefined.slice(0, PRECISE_SIZE)
      : this.missing.slice(0, FAST_SIZE);
    if (chunks.length === 0 || (precise && this.failed)) return;
    this.busy = true;
    void this.fetch(chunks, precise, this.version);
  }

  private requestEntities(): void {
    if (this.categoryBusy || this.categoryFailed || document.hidden) return;
    const chunks = this.missingEntities.slice(0, CATEGORY_SIZE);
    if (chunks.length === 0) return;
    this.categoryBusy = true;
    void this.fetchEntities(chunks, this.version);
  }

  private async fetchEntities(chunks: string[], version: number): Promise<void> {
    let reply: SearchReply | undefined;
    try {
      reply = (await this.send({
        protocolVersion: 1,
        target: "background",
        category: true,
        type: "search",
        profiles: this.categories,
        chunks,
      })) as SearchReply | undefined;
    } catch (error) {
      console.error(error);
    }
    if (version !== this.version) return;
    if (reply?.status === "downloading") {
      setTimeout(() => {
        if (version !== this.version) return;
        this.categoryBusy = false;
        this.requestEntities();
      }, PRECISE_RETRY_MS);
      return;
    }
    this.categoryBusy = false;
    const matches = reply?.status === "ready" ? reply.matches : undefined;
    // A change of the profiles or a new page tries again.
    if (!matches) return void (this.categoryFailed = true);
    chunks.forEach((chunk, index) =>
      this.entities.set(
        chunk,
        matches.filter((match) => match.chunkIndex === index),
      ),
    );
    this.changed();
  }

  private async fetch(chunks: string[], precise: boolean, version: number): Promise<void> {
    let reply: SearchReply | undefined;
    try {
      reply = (await this.send({
        protocolVersion: 1,
        target: "background",
        precise,
        type: "search",
        profiles: this.profiles,
        chunks,
      })) as SearchReply | undefined;
    } catch (error) {
      console.error(error);
    }
    // The profiles may have changed in the meantime.
    if (version !== this.version) return;

    if (reply?.status === "downloading") {
      setTimeout(
        () => {
          if (version !== this.version) return;
          this.busy = false;
          this.request();
        },
        precise ? PRECISE_RETRY_MS : FAST_RETRY_MS,
      );
      return;
    }
    this.busy = false;
    const matches = reply?.status === "ready" ? reply.matches : undefined;
    if (!matches) {
      // The page keeps what it has; refining or a change of profiles tries again.
      if (precise) this.failed = true;
      return;
    }
    const known = precise ? this.precise : this.fast;
    chunks.forEach((chunk, index) =>
      known.set(
        chunk,
        matches.filter((match) => match.chunkIndex === index),
      ),
    );
    this.changed();
  }
}
