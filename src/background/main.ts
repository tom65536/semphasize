import { browser } from "../lib/compat";
import { seedIfEmpty } from "../lib/storage";

browser.runtime.onInstalled.addListener(() => {
  void seedIfEmpty(browser.storage.local);
});
