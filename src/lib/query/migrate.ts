import { escapeRegExp } from "./pattern";
import { trimChunk } from "./tokenizer";

const WORDS = /^[\p{L}\p{M}\p{N}@]+([-\u2010\u2011][\p{L}\p{M}\p{N}@]+)*$/u;

/** Turns a plain search term of schema version 2 into a query with the same meaning. */
export function termToQuery(term: string): string {
  return term
    .split(/\s+/)
    .map((chunk) => {
      const { start, end } = trimChunk(chunk);
      const inner = chunk.slice(start, end);
      if (!inner) return "";
      // Separate words match both the hyphenated and the spaced spelling.
      if (WORDS.test(inner)) return inner.replace(/[-\u2010\u2011]/g, " ");
      return `/${escapeRegExp(inner)}/`;
    })
    .filter(Boolean)
    .join(" ");
}

/** A regex suggestion for input like `c++`, whose symbols would be ignored. */
export function regexHints(query: string): string[] {
  return query.split(/\s+/).flatMap((chunk) => {
    if (chunk.startsWith("/") || chunk.startsWith("<<")) return [];
    const { start, end } = trimChunk(chunk);
    const inner = chunk.slice(start, end);
    const lost = inner.includes("+") || /^\.\p{L}/u.test(inner) || /^\p{L}#$/u.test(inner);
    return lost ? [`/${escapeRegExp(inner)}/`] : [];
  });
}
