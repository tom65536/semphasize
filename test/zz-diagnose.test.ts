// Temporary: does pruning or quantization cost quality?
import { createHash } from "node:crypto";
import { Tokenizer } from "@huggingface/tokenizers";
import { it } from "vitest";
import { prune } from "../scripts/prune.mjs";
import { cosine, normalize } from "../src/lib/similarity";
import { createStaticModel } from "../src/lib/static-model";

const BASE =
  "https://huggingface.co/minishlab/potion-multilingual-128M/resolve/73908c3438cf03b6a01bcb9611d62b23d0726f08/";
const PAIRS = [
  ["Klimawandel", "Die Erderwärmung lässt die Gletscher schmelzen."],
  ["Auto", "Der neue Wagen fährt sehr schnell."],
  ["climate change", "Die Erderwärmung lässt die Gletscher schmelzen."],
  ["climate change", "Global warming is melting the glaciers."],
  ["Datenschutz", "Die Firma speichert persönliche Angaben ihrer Kunden."],
  ["artificial intelligence", "Neural networks learn to recognize images."],
  ["Fußball", "Die Mannschaft gewann das Spiel mit drei Toren."],
  ["Inflation", "Die Preise für Lebensmittel steigen immer weiter."],
  ["Auto", "Die Sitzung wurde auf Freitag verschoben."],
  ["heart disease", "The museum opens at ten in the morning."],
] as const;

it("compares variants", { timeout: 600_000 }, async () => {
  const get = async (path: string) => Buffer.from(await (await fetch(BASE + path)).arrayBuffer());
  const tokenizerJson = JSON.parse(String(await get("tokenizer.json")));
  const weights = await get("model.safetensors");
  console.log("sha", createHash("sha256").update(weights).digest("hex").slice(0, 8));
  const length = Number(weights.readBigUInt64LE(0));
  const matrix = new Float32Array(new Uint8Array(weights.subarray(8 + length)).buffer);

  const tokenizer = new Tokenizer(tokenizerJson, {});
  const full = (text: string) => {
    const vector = new Float32Array(256);
    for (const id of tokenizer.encode(text, { add_special_tokens: false }).ids) {
      if (id === tokenizerJson.model.unk_id) continue;
      for (let i = 0; i < 256; i++) vector[i] = vector[i]! + matrix[id * 256 + i]!;
    }
    return normalize(vector);
  };
  const variants: [string, (text: string) => Promise<Float32Array>][] = [
    ["full", async (text) => full(text)],
  ];
  for (const keep of [80_000, 150_000, 1e9]) {
    const result = prune(tokenizerJson, matrix, 256, keep);
    const model = createStaticModel(result.tokenizer, result.data.buffer as ArrayBuffer, 256);
    console.log(keep, "tokens", result.tokenizer.model.vocab.length, "bytes", result.data.length);
    variants.push([String(keep), async (text) => (await model.embed([text]))[0]!]);
  }
  for (const [phrase, sentence] of PAIRS) {
    const scores = [];
    for (const [name, embed] of variants) {
      scores.push(`${name}=${cosine(await embed(phrase), await embed(sentence)).toFixed(3)}`);
    }
    console.log("DIAG", phrase, "|", sentence.slice(0, 30), scores.join(" "));
  }
});
