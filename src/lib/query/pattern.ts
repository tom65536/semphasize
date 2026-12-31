import { stemmer as english } from "@orama/stemmers/english";
import { stemmer as german } from "@orama/stemmers/german";
import type { Piece } from "./parser";

export type Language = "en" | "de";

export interface Options {
  caseSensitive: boolean;
  stemming: boolean;
  language: Language;
}

const stemmers: Record<Language, (word: string) => string> = { en: english, de: german };

/** Spellings that a character of a term also finds. */
const COLLATION: Record<string, string[]> = {
  ä: ["ä", "ae", "a"],
  ö: ["ö", "oe", "o"],
  ü: ["ü", "ue", "u"],
  ß: ["ß", "ss", "s"],
};

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

type Element = "?" | "#" | "!" | string[];

/**
 * Matches a term with wildcards and umlauts against a whole word. It follows all
 * alternatives at once instead of backtracking, so no term can get stuck.
 */
function termMatcher(term: string, caseSensitive: boolean): (text: string) => boolean {
  const fold = (text: string): string => (caseSensitive ? text : text.toLowerCase());
  const elements: Element[] = Array.from(
    term.replace(/\u00ad/g, "").normalize("NFC"),
    (char): Element => {
      if (char === "?" || char === "#" || char === "!") return char;
      const spellings = COLLATION[char.toLowerCase()];
      if (!spellings) return [fold(char)];
      // Keep the case of the letter: `Ä` finds `Ae`.
      const upper = char !== char.toLowerCase();
      return spellings.map((s, i) =>
        fold(upper ? (i === 0 ? char : s[0]!.toUpperCase() + s.slice(1)) : s),
      );
    },
  );

  return (input) => {
    const text = fold(input);
    let positions = new Set([0]);
    for (const element of elements) {
      const next = new Set<number>();
      for (const at of positions) {
        if (element === "?") {
          for (let i = at; i <= text.length; i++) next.add(i);
          break; // The smallest position already covers all later ones.
        }
        if (element === "#") next.add(at);
        if (element === "#" || element === "!") {
          if (at < text.length) next.add(at + 1);
        } else {
          for (const spelling of element) {
            if (text.startsWith(spelling, at)) next.add(at + spelling.length);
          }
        }
      }
      positions = new Set([...next].sort((a, b) => a - b));
      if (positions.size === 0) return false;
    }
    return positions.has(text.length);
  };
}

/** Regular expression source of a term, for terms written together with a regex. */
function termSource(term: string): string {
  return Array.from(term.normalize("NFC"), (char) => {
    if (char === "#") return ".?";
    if (char === "?") return ".*";
    if (char === "!") return ".";
    const spellings = COLLATION[char];
    return spellings ? `(?:${spellings.join("|")})` : escapeRegExp(char);
  }).join("");
}

/** Compares the case of the part that word and term share with their stem. */
function sameCase(word: string, term: string, stem: string): boolean {
  const length = Math.min(stem.length, word.length, term.length);
  return word.slice(0, length) === term.slice(0, length);
}

/** Returns a test for one token; overlaid tokens are only for regular expressions. */
export function compilePieces(
  pieces: readonly Piece[],
  options: Options,
): (text: string, overlay: boolean) => boolean {
  const hasRegex = pieces.some((piece) => piece.kind === "regex");
  const word = pieces.map((piece) => piece.value).join("");
  let test: (text: string) => boolean;
  if (hasRegex) {
    const source = pieces
      .map((piece) => (piece.kind === "regex" ? `(?:${piece.value})` : termSource(piece.value)))
      .join("");
    const pattern = new RegExp(`^(?:${source})$`, options.caseSensitive ? "u" : "iu");
    test = (text) => pattern.test(text);
  } else {
    test = termMatcher(word, options.caseSensitive);
  }

  const stem = stemmers[options.language];
  const wanted =
    options.stemming && !hasRegex && !/[#?!]/.test(word) ? stem(word.toLowerCase()) : null;

  const cache = new Map<string, boolean>();
  return (text, overlay) => {
    if (overlay && !hasRegex) return false;
    let result = cache.get(text);
    if (result === undefined) {
      result =
        test(text) ||
        (wanted !== null &&
          stem(text.toLowerCase()) === wanted &&
          (!options.caseSensitive || sameCase(text, word, wanted)));
      cache.set(text, result);
    }
    return result;
  };
}
