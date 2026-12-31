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
}

export interface Matcher {
  /** Splits one paragraph into tokens; the result is kept for the next search. */
  prepare(text: string): void;
  search(paragraphs: readonly string[]): SearchResult;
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
    search(texts) {
      const paragraphs = texts.map(prepare);
      // Forget text that the page no longer contains.
      cache = new Map(texts.map((text, i) => [text, paragraphs[i]!]));
      const tokens = combine(paragraphs);
      const matches: Match[][] = texts.map(() => []);
      const counts: Record<string, number> = {};
      for (const profile of profiles) counts[profile.id] = 0;

      for (const { profile, queries } of compiled) {
        const all = queries.flatMap(({ term, evaluate }) => {
          const hits = evaluate(tokens);
          for (const index of new Set(hits.flatMap((hit) => hit.leaves))) {
            const token = tokens[index]!;
            matches[token.paragraph]!.push({
              start: token.start,
              end: token.end,
              term,
              profileId: profile.id,
              priority: profile.priority,
            });
          }
          return hits;
        });
        counts[profile.id] = countDistinct(all);
      }
      return { matches, counts };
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
