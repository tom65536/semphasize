/**
 * The query of a web search, read from the address of the result page only
 * (PLAN 3.3). The content of that page is never read for it.
 */
import { STOP_WORDS } from "./rake";
import { isRecord } from "./profiles";

interface Engine {
  host: RegExp;
  path: RegExp;
  param: string;
}

/** Adding an engine or a host needs approval (AGENTS.md 11). */
const ENGINES: readonly Engine[] = [
  { host: /^(www\.)?google\.(com|de|at|ch)$/, path: /^\/search$/, param: "q" },
  { host: /^(www\.)?bing\.com$/, path: /^\/search$/, param: "q" },
  { host: /^(www\.|html\.)?duckduckgo\.com$/, path: /^\/(html\/?)?$/, param: "q" },
];

export const LAST_QUERY_KEY = "semphasizeLastQuery";
const MAX_QUERY_LENGTH = 200;
const MAX_TERMS = 10;
/** Only letters and digits, possibly joined by hyphens: safe as a query. */
const WORD = /[\p{L}\p{M}\p{N}]+(-[\p{L}\p{M}\p{N}]+)*/gu;

export function extractQuery(address: string): string | undefined {
  const url = new URL(address);
  const engine = ENGINES.find((e) => e.host.test(url.hostname) && e.path.test(url.pathname));
  const query = engine && url.searchParams.get(engine.param)?.trim().replace(/\s+/g, " ");
  return query ? query.slice(0, MAX_QUERY_LENGTH) : undefined;
}

/**
 * Query lines for a profile: every word on its own line, quoted phrases stay
 * together. Stop words, exclusions and operators such as `site:` are left out.
 */
export function queryToTerms(query: string): string[] {
  const terms: string[] = [];
  const add = (words: string[]): void => {
    const term = words.join(" ").toLowerCase();
    if (term && !terms.includes(term)) terms.push(term);
  };
  for (const [part, phrase] of query.matchAll(/"([^"]*)"|[^\s"]+/g)) {
    if (phrase !== undefined) {
      add(phrase.match(WORD) ?? []);
      continue;
    }
    if (part.startsWith("-") || part.includes(":") || part === "OR" || part === "AND") continue;
    for (const word of part.match(WORD) ?? []) {
      const lower = word.toLowerCase();
      if (!STOP_WORDS.en.has(lower) && !STOP_WORDS.de.has(lower)) add([word]);
    }
  }
  return terms.slice(0, MAX_TERMS);
}

export interface LastQuery {
  query: string;
  /** Already adopted or dismissed by the user. */
  handled: boolean;
}

export function parseLastQuery(value: unknown): LastQuery | undefined {
  if (!isRecord(value) || typeof value.query !== "string") return undefined;
  return { query: value.query, handled: value.handled === true };
}
