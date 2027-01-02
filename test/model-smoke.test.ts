/**
 * Runs the real model, as downloaded from Hugging Face. Only in CI:
 * `MODEL_SMOKE=1 npx vitest run --config vitest.smoke.config.ts`.
 */
import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import * as ort from "onnxruntime-web/wasm";
import { expect, it } from "vitest";
import { chunkText } from "../src/lib/embedder";
import { loadModelFiles } from "../src/lib/model-store";
import { createGliner } from "../src/lib/gliner-model";
import { createModel } from "../src/lib/onnx-model";
import { createStaticModel } from "../src/lib/static-model";
import { staticThreshold } from "../src/lib/thresholds";
import { cosine } from "../src/lib/similarity";
import { GLINER_SMALL, MULTILINGUAL, STATIC } from "../src/models/config";
import { TOPICS } from "./eval/topics";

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
  ["solar energy", "Photovoltaic panels turn sunlight into electricity.", true],
  ["Datenschutz", "Die Firma speichert persönliche Angaben ihrer Kunden.", true],
  ["heart disease", "Doctors warn that high blood pressure damages the heart.", true],
  ["Wohnungsnot", "In den Städten fehlen bezahlbare Wohnungen.", true],
  ["artificial intelligence", "Neural networks learn to recognize images.", true],
  ["Fußball", "Die Mannschaft gewann das Spiel mit drei Toren.", true],
  ["election", "Voters will choose a new parliament in May.", true],
  ["Inflation", "Die Preise für Lebensmittel steigen immer weiter.", true],
  ["solar energy", "He sent the letter to the wrong address.", false],
  ["Datenschutz", "Der Hund schläft unter dem Küchentisch.", false],
  ["heart disease", "The museum opens at ten in the morning.", false],
  ["Wohnungsnot", "Das Orchester probt für das Konzert.", false],
  ["artificial intelligence", "The soup needs a little more salt.", false],
  ["Fußball", "Die Rechnung ist bis Monatsende zu bezahlen.", false],
  ["election", "Water boils at one hundred degrees.", false],
  ["Inflation", "Wir wandern am Wochenende in den Bergen.", false],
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

it("finds related sentences with the static embeddings", async () => {
  const folder = `public/${STATIC.baseUrl}`;
  let started = performance.now();
  const zipped = await readFile(`${folder}tokenizer.json.gz`);
  const tokenizer = JSON.parse(String(gunzipSync(zipped))) as unknown;
  const data = await readFile(`${folder}embeddings.bin`);
  const model = createStaticModel(tokenizer, new Uint8Array(data).buffer, STATIC.dim);
  console.log("static load ms", Math.round(performance.now() - started), "bytes", data.length);

  const scores = [];
  for (const [phrase, sentence, related] of PAIRS) {
    const [a, b] = await model.embed([phrase, sentence]);
    const score = cosine(a!, b!);
    console.log("static", score.toFixed(3), related ? "related  " : "unrelated", phrase);
    scores.push({ score, related });
  }

  const chunks = chunkText(
    "The committee discussed the budget for the next year in some detail. ".repeat(725),
  );
  started = performance.now();
  await model.embed(chunks.map((chunk) => chunk.text));
  console.log("static", chunks.length, "chunks in ms", Math.round(performance.now() - started));

  for (const preset of [0.55, 0.45, 0.35]) {
    const threshold = staticThreshold(preset);
    const found = scores.filter((s) => s.related && s.score >= threshold).length;
    const wrong = scores.filter((s) => !s.related && s.score >= threshold).length;
    console.log("static threshold", threshold.toFixed(2), "found", found, "wrong", wrong);
    if (preset >= 0.45) expect(wrong).toBe(0);
  }

  // Larger set in all four directions: every phrase against every sentence.
  const known = new Map<string, Float32Array>();
  for (const topic of TOPICS) {
    for (const text of [...topic.en, ...topic.de]) {
      known.set(text, (await model.embed([text]))[0]!);
    }
  }
  const directions = [
    ["en", "en"],
    ["de", "de"],
    ["en", "de"],
    ["de", "en"],
  ] as const;
  for (const threshold of [0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4]) {
    const parts = directions.map(([from, to]) => {
      let found = 0;
      let wrong = 0;
      TOPICS.forEach((a, i) =>
        TOPICS.forEach((b, j) => {
          if (cosine(known.get(a[from][0])!, known.get(b[to][1])!) < threshold) return;
          if (i === j) found++;
          else wrong++;
        }),
      );
      return `${from}>${to} ${found}/${TOPICS.length} wrong ${wrong}/${TOPICS.length * (TOPICS.length - 1)}`;
    });
    console.log("static topics", threshold.toFixed(2), parts.join(" | "));
  }
});

it("finds passages of categories in German and English", { timeout: 900_000 }, async () => {
  const stored = new Map<string, Response>();
  const cache = {
    match: async (url: RequestInfo | URL) => stored.get(String(url))?.clone(),
    put: async (url: RequestInfo | URL, response: Response) =>
      void stored.set(String(url), response),
  };
  const data = await loadModelFiles(GLINER_SMALL, { cache, fetch }, () => undefined);
  let started = performance.now();
  const model = await createGliner(GLINER_SMALL, data);
  console.log("gliner load ms", Math.round(performance.now() - started));

  const labels = ["Person", "Organisation", "Ort", "chemical compound"];
  const cases: [string, [string, string][]][] = [
    [
      "Angela Merkel besuchte am Dienstag das Werk von Siemens in München.",
      [
        ["Angela Merkel", "Person"],
        ["Siemens", "Organisation"],
        ["München", "Ort"],
      ],
    ],
    [
      "Marie Curie isolated radium chloride at the University of Paris.",
      [
        ["Marie Curie", "Person"],
        ["radium chloride", "chemical compound"],
        ["University of Paris", "Organisation"],
      ],
    ],
  ];
  started = performance.now();
  for (const [text, expected] of cases) {
    const found = (await model.find(text, labels, 0.5)).map((entity) => [
      text.slice(entity.start, entity.end),
      labels[entity.label],
    ]);
    expect(found).toEqual(expected);
  }
  console.log("gliner ms per sentence", Math.round((performance.now() - started) / cases.length));
});
