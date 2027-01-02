/** Chrome: a service worker cannot run the model, an offscreen document does. */
import { browser } from "../lib/compat";
import { start } from "./common";

const PAGE = "src/offscreen/index.html";
let creating: Promise<void> | undefined;

async function createDocument(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({
    url: PAGE,
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: "Runs the on-device language model (WebAssembly).",
  });
}

/** A document that is still loading exists already but does not listen yet. */
function ensureDocument(): Promise<void> {
  creating ??= createDocument().finally(() => (creating = undefined));
  return creating;
}

start(async (request) => {
  await ensureDocument();
  return browser.runtime.sendMessage({ ...request, target: "offscreen" });
});
