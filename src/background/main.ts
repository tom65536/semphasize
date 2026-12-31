/** Chrome: a service worker cannot run the model, an offscreen document does. */
import { browser } from "../lib/compat";
import { start } from "./common";

const PAGE = "src/offscreen/index.html";
let creating: Promise<void> | undefined;

async function ensureDocument(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen
    .createDocument({
      url: PAGE,
      reasons: [chrome.offscreen.Reason.WORKERS],
      justification: "Runs the on-device language model (WebAssembly).",
    })
    .finally(() => (creating = undefined));
  await creating;
}

start(async (request) => {
  await ensureDocument();
  return browser.runtime.sendMessage({ ...request, target: "offscreen" });
});
