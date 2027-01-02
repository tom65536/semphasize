import { extractQuery, LAST_QUERY_KEY, parseLastQuery } from "../lib/serp";
import type { StorageArea } from "../lib/storage";
import { browser } from "../lib/compat";

/** Remembers the last web search, on this device only and only that one. */
export class SearchCapture {
  private seen: string | undefined;

  constructor(private readonly area: StorageArea) {}

  async capture(address: string): Promise<void> {
    const query = extractQuery(address);
    // Nothing of private windows is ever stored.
    if (!query || query === this.seen || browser.extension.inIncognitoContext) return;
    this.seen = query;
    const stored = await this.area.get(LAST_QUERY_KEY);
    if (parseLastQuery(stored[LAST_QUERY_KEY])?.query === query) return;
    await this.area.set({ [LAST_QUERY_KEY]: { query, handled: false } });
  }
}
