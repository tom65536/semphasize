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

const COLLATION: Record<string, string> = {
  ä: "(?:ä|ae?)",
  ö: "(?:ö|oe?)",
  ü: "(?:ü|ue?)",
  Ä: "(?:Ä|Ae?)",
  Ö: "(?:Ö|Oe?)",
  Ü: "(?:Ü|Ue?)",
  ß: "(?:ß|ss?)",
  ẞ: "(?:ẞ|SS?)",
};
const WILDCARDS: Record<string, string> = { "#": ".?", "?": ".*", "!": "." };

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function termSource(term: string): string {
  return Array.from(
    term.replace(/\u00ad/g, "").normalize("NFC"),
    (char) => WILDCARDS[char] ?? COLLATION[char] ?? escapeRegExp(char),
  ).join("");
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
  const source = pieces
    .map((piece) => (piece.kind === "regex" ? `(?:${piece.value})` : termSource(piece.value)))
    .join("");
  const pattern = new RegExp(`^(?:${source})$`, options.caseSensitive ? "u" : "iu");

  const word = pieces.map((piece) => piece.value).join("");
  const stem = stemmers[options.language];
  const wanted =
    options.stemming && !hasRegex && !/[#?!]/.test(word) ? stem(word.toLowerCase()) : null;

  const cache = new Map<string, boolean>();
  return (text, overlay) => {
    if (overlay && !hasRegex) return false;
    let result = cache.get(text);
    if (result === undefined) {
      result =
        pattern.test(text) ||
        (wanted !== null &&
          stem(text.toLowerCase()) === wanted &&
          (!options.caseSensitive || sameCase(text, word, wanted)));
      cache.set(text, result);
    }
    return result;
  };
}
