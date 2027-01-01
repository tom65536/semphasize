import { isErased, type Range } from "./erase";
import type { Profile } from "./profiles";
import { compileQuery, countDistinct, type Evaluator } from "./query/evaluate";
import { parseQuery } from "./query/parser";
import type { Language } from "./query/pattern";
import { combine, tokenizeParagraph, type Paragraph } from "./query/tokenizer";

export type { Language };

export interface Match {
  start: number;
  end: number;
  profileId: string;
  /** The query line that found the match. */
  term: string;
  priority: number;
}

export interface SearchResult {
  /** Matches of each paragraph, including overlapping ones. */
  matches: Match[][];
  /** Hits per profile id. */
  counts: Record<string, number>;
  /** Ranges of each paragraph in which hits of other profiles do not count. */
  erased: Range[][];
}

export interface Matcher {
  /** Splits one paragraph into tokens; the result is kept for the next search. */
  prepare(text: string): void;
  /** `erased` adds ranges of semantic erasers to those of the literal ones. */
  search(paragraphs: readonly string[], erased?: readonly (readonly Range[])[]): SearchResult;
}

export function detectLanguage(lang: string): Language {
  return lang.toLowerCase().startsWith("de") ? "de" : "en";
}

/**
 * Creates a matcher for all enabled literal profiles. Every term line is a
 * query of its own; lines with syntax errors are left out.
 */
export function createMatcher(profiles: readonly Profile[], language: Language): Matcher {
  const compiled = profiles
    .filter((profile) => profile.enabled && profile.mode === "literal")
    .map((profile) => ({
      profile,
      queries: profile.terms.flatMap((term) => {
        try {
          const options = {
            language,
            caseSensitive: profile.caseSensitive,
            stemming: profile.stemming,
          };
          return [{ term, evaluate: compileQuery(parseQuery(term), options) as Evaluator }];
        } catch {
          return [];
        }
      }),
    }));

  let cache = new Map<string, Paragraph>();
  const prepare = (text: string): Paragraph => {
    let paragraph = cache.get(text);
    if (!paragraph) cache.set(text, (paragraph = tokenizeParagraph(text)));
    return paragraph;
  };

  return {
    prepare: (text) => void prepare(text),
    search(texts, outside = []) {
      const paragraphs = texts.map(prepare);
      // Forget text that the page no longer contains.
      cache = new Map(texts.map((text, i) => [text, paragraphs[i]!]));
      const tokens = combine(paragraphs);
      const matches: Match[][] = texts.map(() => []);
      const erased: Range[][] = texts.map((_, i) => [...(outside[i] ?? [])]);
      const counts: Record<string, number> = {};
      for (const profile of profiles) counts[profile.id] = 0;

      // Erasers come first: what they hit is gone for all others.
      const ordered = [...compiled].sort(
        (a, b) => Number(b.profile.eraser) - Number(a.profile.eraser),
      );
      for (const { profile, queries } of ordered) {
        const all = queries.flatMap(({ term, evaluate }) => {
          let hits = evaluate(tokens);
          if (!profile.eraser) {
            hits = hits.filter((hit) =>
              hit.leaves.every((i) => !isErased(tokens[i]!, erased[tokens[i]!.paragraph])),
            );
          }
          for (const index of new Set(hits.flatMap((hit) => hit.leaves))) {
            const token = tokens[index]!;
            const { start, end } = token;
            if (profile.eraser) {
              erased[token.paragraph]!.push({ start, end });
              continue;
            }
            matches[token.paragraph]!.push({
              start,
              end,
              term,
              profileId: profile.id,
              priority: profile.priority,
            });
          }
          return hits;
        });
        counts[profile.id] = countDistinct(all);
      }
      return { matches, counts, erased };
    },
  };
}

/**
 * Removes overlaps: higher profile priority wins, then the earlier and the
 * longer match. The result is ordered by position.
 */
export function resolveOverlaps(matches: readonly Match[]): Match[] {
  const ranked = [...matches].sort(
    (a, b) => a.priority - b.priority || a.start - b.start || b.end - a.end,
  );
  const accepted: Match[] = [];
  for (const match of ranked) {
    if (accepted.every((other) => match.end <= other.start || match.start >= other.end)) {
      accepted.push(match);
    }
  }
  return accepted.sort((a, b) => a.start - b.start);
}
