import { stemmer as english } from "@orama/stemmers/english";
import { stemmer as german } from "@orama/stemmers/german";
import type { Profile } from "./profiles";

export interface Match {
  start: number;
  end: number;
  profileId: string;
  term: string;
  priority: number;
}

export type Language = "en" | "de";

const stemmers: Record<Language, (word: string) => string> = { en: english, de: german };
const WORD = /[\p{L}\p{M}\p{N}_]+/gu;
const BOUNDARY_BEFORE = "(?<![\\p{L}\\p{M}\\p{N}_])";
const BOUNDARY_AFTER = "(?![\\p{L}\\p{M}\\p{N}_])";

export function detectLanguage(lang: string): Language {
  return lang.toLowerCase().startsWith("de") ? "de" : "en";
}

export function escapeRegExp(term: string): string {
  return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRegExp(term: string, caseSensitive: boolean): RegExp {
  const body = term.split(" ").map(escapeRegExp).join("\\s+");
  // Boundaries only apply where the term itself starts or ends with a word character.
  const before = /^[\p{L}\p{M}\p{N}_]/u.test(term) ? BOUNDARY_BEFORE : "";
  const after = /[\p{L}\p{M}\p{N}_]$/u.test(term) ? BOUNDARY_AFTER : "";
  return new RegExp(before + body + after, caseSensitive ? "gu" : "giu");
}

interface Word {
  text: string;
  stem: string;
  start: number;
  end: number;
}

function words(text: string, language: Language): Word[] {
  return Array.from(text.matchAll(WORD), (found) => ({
    text: found[0],
    stem: stemmers[language](found[0].toLowerCase()),
    start: found.index,
    end: found.index + found[0].length,
  }));
}

/** Compares the case of the part that word and term share with their stem. */
function sameCase(word: Word, term: Word): boolean {
  const length = Math.min(word.stem.length, word.text.length, term.text.length);
  return word.text.slice(0, length) === term.text.slice(0, length);
}

/**
 * Creates a matcher for all enabled literal profiles. The returned function
 * yields every raw match in a text, including overlapping ones.
 */
export function createMatcher(
  profiles: readonly Profile[],
  language: Language,
): (text: string) => Match[] {
  const active = profiles.filter((profile) => profile.enabled && profile.mode === "literal");
  const exact = active
    .filter((profile) => !profile.stemming)
    .flatMap((profile) =>
      profile.terms.map((term) => ({
        profile,
        term,
        pattern: termRegExp(term, profile.caseSensitive),
      })),
    );
  const stemmed = active
    .filter((profile) => profile.stemming)
    .flatMap((profile) =>
      profile.terms.map((term) => ({ profile, term, parts: words(term, language) })),
    )
    .filter((entry) => entry.parts.length > 0);

  return (text) => {
    const matches: Match[] = [];
    const add = (profile: Profile, term: string, start: number, end: number): void => {
      matches.push({ start, end, term, profileId: profile.id, priority: profile.priority });
    };

    for (const { profile, term, pattern } of exact) {
      for (const found of text.matchAll(pattern)) {
        add(profile, term, found.index, found.index + found[0].length);
      }
    }

    const textWords = stemmed.length > 0 ? words(text, language) : [];
    for (const { profile, term, parts } of stemmed) {
      for (let i = 0; i + parts.length <= textWords.length; i++) {
        const hit = parts.every((part, j) => {
          const word = textWords[i + j]!;
          const previous = textWords[i + j - 1];
          if (j > 0 && previous && !/^[\s-]+$/.test(text.slice(previous.end, word.start)))
            return false;
          return word.stem === part.stem && (!profile.caseSensitive || sameCase(word, part));
        });
        if (hit) add(profile, term, textWords[i]!.start, textWords[i + parts.length - 1]!.end);
      }
    }
    return matches;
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
