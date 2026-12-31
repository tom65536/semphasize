import { chunkText, type Chunk } from "../lib/embedder";
import type { Span } from "../lib/layers";
import type { Profile } from "../lib/profiles";
import type { SearchReply, SemanticMatch, SemanticProfile } from "../lib/protocol";

/** Chunks per request: small enough for first highlights to appear early. */
const REQUEST_SIZE = 32;
const RETRY_MS = 2000;

export interface SemanticResult {
  /** Spans of each paragraph. */
  spans: Span[][];
  /** Matching chunks per profile id. */
  counts: Record<string, number>;
  complete: boolean;
}

/** Sends the sentences of the page to the engine and remembers the answers. */
export class SemanticSearch {
  private profiles: SemanticProfile[] = [];
  private priority = new Map<string, number>();
  private known = new Map<string, SemanticMatch[]>();
  private missing: string[] = [];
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
    this.profiles = semantic.map(({ id, terms, threshold }) => ({ id, phrases: terms, threshold }));
    this.priority = new Map(semantic.map((profile) => [profile.id, profile.priority]));
    this.known.clear();
    this.missing = [];
    this.busy = false;
    this.failed = false;
    this.version++;
  }

  /** Marks what is known already and notes what has to be asked for. */
  search(paragraphs: readonly string[]): SemanticResult {
    const counts: Record<string, number> = {};
    const missing = new Set<string>();
    const spans = paragraphs.map((text) => {
      if (this.profiles.length === 0) return [];
      return chunkText(text).flatMap((chunk: Chunk) => {
        const matches = this.known.get(chunk.text);
        if (!matches) {
          missing.add(chunk.text);
          return [];
        }
        for (const { profileId } of matches) counts[profileId] = (counts[profileId] ?? 0) + 1;
        return matches.map((match) => ({
          start: chunk.start,
          end: chunk.end,
          layer: "semantic" as const,
          profileId: match.profileId,
          term: this.profiles.find((p) => p.id === match.profileId)?.phrases[match.termId] ?? "",
          priority: this.priority.get(match.profileId) ?? 0,
        }));
      });
    });
    this.missing = [...missing];
    return { spans, counts, complete: missing.size === 0 };
  }

  /** Asks for the next unknown chunks, unless the tab is hidden. */
  request(): void {
    if (this.busy || this.failed || this.missing.length === 0 || document.hidden) return;
    this.busy = true;
    void this.fetch(this.missing.slice(0, REQUEST_SIZE), this.version);
  }

  private async fetch(chunks: string[], version: number): Promise<void> {
    let reply: SearchReply | undefined;
    try {
      reply = (await this.send({
        protocolVersion: 1,
        target: "background",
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
      setTimeout(() => {
        if (version !== this.version) return;
        this.busy = false;
        this.request();
      }, RETRY_MS);
      return;
    }
    this.busy = false;
    if (reply?.status !== "ready" || !reply.matches) {
      // The page stays usable with literal hits; a reload of the profiles tries again.
      this.failed = true;
      return;
    }
    const matches = reply.matches;
    chunks.forEach((chunk, index) =>
      this.known.set(
        chunk,
        matches.filter((match) => match.chunkIndex === index),
      ),
    );
    this.changed();
  }
}
