/** Collects the sentences of the page for the sidebar and scrolls to them. */
import { chunkText } from "../lib/embedder";
import type { Analysis } from "../lib/erase";
import { collectSegments, MARK_SELECTOR, type Segment } from "../lib/highlighter";
import type { Snippets } from "../lib/messages";
import type { Profile } from "../lib/profiles";
import { MAX_RANK_CHUNKS, type SearchReply } from "../lib/protocol";
import type { RankMatch, Structure } from "../lib/ranking";

const TOP_K = 10;
const RETRY_MS = 200;
const MAX_TRIES = 50;
const FLASH_MS = 1500;
const AUXILIARY = "nav,aside,footer,[role=navigation],[role=complementary],[role=contentinfo]";
const MAIN = "h1,h2,h3,h4,h5,h6,main,article,[role=main]";

/** Where a snippet was found, kept to scroll to it later. */
interface Place {
  /** Text of the block and which of the equal blocks it is. */
  block: string;
  occurrence: number;
  start: number;
  end: number;
}

function structureOf(segment: Segment): Structure {
  const element = segment.nodes[0]!.parentElement!;
  if (element.closest(AUXILIARY)) return 2;
  return element.closest(MAIN) ? 0 : 1;
}

export class SidebarSource {
  private places: Place[] = [];

  constructor(private readonly send: (message: object) => Promise<unknown>) {}

  async snippets(
    page: Analysis & { segments: Segment[] },
    profiles: readonly Profile[],
  ): Promise<Snippets> {
    const chunks: string[] = [];
    const structure: Structure[] = [];
    const places: Place[] = [];
    const matches: RankMatch[] = [];
    const seen = new Map<string, number>();
    /** Equal sentences are listed once, at their best place. */
    const known = new Map<string, number>();

    page.segments.forEach((segment, i) => {
      const occurrence = seen.get(segment.text) ?? 0;
      seen.set(segment.text, occurrence + 1);
      const level = structureOf(segment);
      for (const chunk of chunkText(segment.text, 1)) {
        let index = known.get(chunk.text);
        const place = { block: segment.text, occurrence, start: chunk.start, end: chunk.end };
        const first = index === undefined;
        if (index === undefined) {
          if (chunks.length >= MAX_RANK_CHUNKS) continue;
          index = chunks.push(chunk.text) - 1;
          known.set(chunk.text, index);
          structure.push(level);
          places.push(place);
        } else if (level < structure[index]!) {
          structure[index] = level;
          places[index] = place;
        }
        // The hits of a repeated sentence count only once.
        if (!first) continue;
        for (const span of page.spans[i]!) {
          if (span.start >= chunk.end || span.end <= chunk.start) continue;
          const found = { chunkIndex: index, profileId: span.profileId! };
          if (span.layer === "literal") matches.push({ ...found, term: span.term });
          else matches.push({ ...found, score: span.score });
        }
      }
    });

    const active = profiles.filter((p) => p.enabled && !p.eraser && p.terms.length > 0);
    const request = {
      protocolVersion: 1,
      target: "background",
      type: "rank",
      topK: TOP_K,
      chunks,
      structure,
      profiles: active.map(({ id, mode, terms }) => ({ id, mode, terms })),
      matches,
    };
    let reply: SearchReply | undefined;
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      reply = (await this.send(request)) as SearchReply | undefined;
      if (reply?.status !== "downloading") break;
      await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    }
    if (reply?.status !== "ready") throw new Error("Ranking is not available");

    const colors = new Map(active.map((p) => [p.id, p.color]));
    const ranked = reply.snippets ?? [];
    this.places = ranked.map((snippet) => places[snippet.chunkIndex]!);
    return {
      profiles: active.map(({ id, color, terms }) => ({
        id,
        color,
        terms,
        overall: reply.overall?.[id] ?? 0,
      })),
      snippets: ranked.map(({ chunkIndex, profileId }) => ({
        profileId,
        color: colors.get(profileId)!,
        text: chunks[chunkIndex]!,
      })),
    };
  }

  /** Scrolls to the first mark of the snippet and lets it flash. */
  reveal(index: number): boolean {
    const place = this.places[index];
    if (!place) return false;
    const segment = collectSegments(document.body, true).filter((s) => s.text === place.block)[
      place.occurrence
    ];
    if (!segment) return false;
    let offset = 0;
    for (const node of segment.nodes) {
      const end = offset + node.data.length;
      const mark = node.parentElement!.closest<HTMLElement>(MARK_SELECTOR);
      if (mark && offset < place.end && end > place.start) {
        mark.scrollIntoView({ block: "center" });
        mark.dataset.shFlash = "";
        setTimeout(() => delete mark.dataset.shFlash, FLASH_MS);
        return true;
      }
      offset = end;
    }
    return false;
  }
}
