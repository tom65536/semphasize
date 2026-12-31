import { browser } from "../lib/compat";
import { isBadgeRequest } from "../lib/messages";
import { seedIfEmpty } from "../lib/storage";

browser.runtime.onInstalled.addListener(() => {
  void seedIfEmpty(browser.storage.local);
});

browser.runtime.onMessage.addListener((message: unknown, sender) => {
  if (!isBadgeRequest(message) || sender.tab?.id === undefined) return undefined;
  const text = message.alerts > 0 ? String(message.alerts) : "";
  return browser.action.setBadgeText({ tabId: sender.tab.id, text });
});
