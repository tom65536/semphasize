/**
 * Runs the real model, as downloaded from Hugging Face. Only in CI:
 * `MODEL_SMOKE=1 npx vitest run --config vitest.smoke.config.ts`.
 */
import { readFile } from "node:fs/promises";
import * as ort from "onnxruntime-web/wasm";
import { expect, it } from "vitest";
import { chunkText } from "../src/lib/embedder";
import { loadModelFiles } from "../src/lib/model-store";
import { createModel } from "../src/lib/onnx-model";
import { cosine } from "../src/lib/similarity";
import { MULTILINGUAL } from "../src/models/config";

/** [phrase of a profile, sentence, should it be marked?] */
const PAIRS: [string, string, boolean][] = [
  ["car", "The new automobile drives very fast.", true],
  ["climate change", "Global warming is melting the glaciers.", true],
  ["Klimawandel", "Die Erderwärmung lässt die Gletscher schmelzen.", true],
  ["Auto", "Der neue Wagen fährt sehr schnell.", true],
  ["climate change", "Die Erderwärmung lässt die Gletscher schmelzen.", true],
  ["layoffs at a company", "The firm will cut two thousand jobs next year.", true],
  ["car", "She baked a chocolate cake for the party.", false],
  ["climate change", "The bank raised its interest rates again.", false],
  ["Klimawandel", "Er hat gestern einen Kuchen gebacken.", false],
  ["Auto", "Die Sitzung wurde auf Freitag verschoben.", false],
];

it("separates related from unrelated sentences", { timeout: 600_000 }, async () => {
  const stored = new Map<string, Response>();
  const cache = {
    match: async (url: RequestInfo | URL) => stored.get(String(url))?.clone(),
    put: async (url: RequestInfo | URL, response: Response) =>
      void stored.set(String(url), response),
  };
  // In the extension the runtime files are part of the package; Node cannot fetch them.
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await readFile(
    "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
  );
  // The extension pages need CORS headers from the download hosts.
  const probe = await fetch(MULTILINGUAL.baseUrl + MULTILINGUAL.model.path, {
    headers: { origin: "chrome-extension://abc", range: "bytes=0-0" },
  });
  console.log("CORS", probe.headers.get("access-control-allow-origin"), new URL(probe.url).host);

  const data = await loadModelFiles(MULTILINGUAL, { cache, fetch }, () => undefined);
  let started = performance.now();
  const model = await createModel(MULTILINGUAL, data);
  console.log("load ms", Math.round(performance.now() - started));

  const scores = [];
  for (const [phrase, sentence, related] of PAIRS) {
    const [a, b] = await model.embed([phrase, sentence]);
    const score = cosine(a!, b!);
    console.log(score.toFixed(3), related ? "related  " : "unrelated", phrase, "|", sentence);
    scores.push({ score, related });
  }

  // About 50 KB of text in batches of 8.
  const chunks = chunkText(
    "The committee discussed the budget for the next year in some detail. ".repeat(725),
  ).map((chunk, i) => `${chunk.text} ${i}`);
  started = performance.now();
  for (let i = 0; i < chunks.length; i += 8) await model.embed(chunks.slice(i, i + 8));
  console.log(chunks.length, "chunks in ms", Math.round(performance.now() - started));

  const lowest = Math.min(...scores.filter((s) => s.related).map((s) => s.score));
  const highest = Math.max(...scores.filter((s) => !s.related).map((s) => s.score));
  console.log("lowest related", lowest.toFixed(3), "highest unrelated", highest.toFixed(3));
  expect(lowest).toBeGreaterThan(highest);
});
