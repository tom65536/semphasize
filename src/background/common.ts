import { browser } from "../lib/compat";
import { isBadgeRequest } from "../lib/messages";
import { isEngineRequest, type EngineRequest, type SearchReply } from "../lib/protocol";
import { seedIfEmpty } from "../lib/storage";

/** `engine` answers the requests for the model. */
export function start(engine: (request: EngineRequest) => Promise<SearchReply>): void {
  browser.runtime.onInstalled.addListener(() => {
    void seedIfEmpty(browser.storage.local);
  });

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (isEngineRequest(message)) {
      return message.target === "background" ? engine(message) : undefined;
    }
    if (!isBadgeRequest(message) || sender.tab?.id === undefined) return undefined;
    const text = message.alerts > 0 ? String(message.alerts) : "";
    return browser.action.setBadgeText({ tabId: sender.tab.id, text });
  });
}
