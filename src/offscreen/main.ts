import { browser } from "../lib/compat";
import { createEngine } from "../lib/engine-host";
import { isEngineRequest } from "../lib/protocol";

const engine = createEngine();

browser.runtime.onMessage.addListener((message: unknown) =>
  isEngineRequest(message) && message.target === "offscreen" ? engine.handle(message) : undefined,
);
