// Temporary: why do the static embeddings fail across languages?
import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import { readFile } from "node:fs/promises";
import { it } from "vitest";
import { loadModelFiles } from "../../src/lib/model-store";
import { createModel } from "../../src/lib/onnx-model";
import { STOP_WORDS } from "../../src/lib/rake";
import { cosine, normalize } from "../../src/lib/similarity";
import { MULTILINGUAL } from "../../src/models/config";
import { TOPICS } from "./topics";

const HF = "https://huggingface.co/";
const POTION =
  "minishlab/potion-multilingual-128M/resolve/73908c3438cf03b6a01bcb9611d62b23d0726f08/";
const STS =
  "sentence-transformers/static-similarity-mrl-multilingual-v1/resolve/b68f4122911bcffcd6e1f695f2d99cd6788972d8/0_StaticEmbedding/";

type Lang = "en" | "de";
type Embed = (text: string, lang: Lang) => Float32Array;

const get = async (url: string) => {
  const response = await fetch(HF + url);
  if (!response.ok) throw new Error(`${url} ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
};

async function load(base: string) {
  const json = JSON.parse(String(await get(base + "tokenizer.json")));
  const weights = await get(base + "model.safetensors");
  const length = Number(weights.readBigUInt64LE(0));
  const header = JSON.parse(String(weights.subarray(8, 8 + length))) as Record<
    string,
    { shape: number[]; dtype: string; data_offsets: number[] }
  >;
  const [name, info] = Object.entries(header).find(([key]) => key !== "__metadata__")!;
  const [rows, dim] = info.shape as [number, number];
  const matrix = new Float32Array(
    new Uint8Array(
      weights.subarray(8 + length + info.data_offsets[0]!, 8 + length + info.data_offsets[1]!),
    ).buffer,
  );
  const tokenizer = new Tokenizer(json, {});
  const unk = json.model.unk_id ?? json.model.vocab[json.model.unk_token];
  console.log("MODEL", base.split("/")[1], name, info.dtype, rows, dim, "unk", unk);
  return { tokenizer, matrix, dim, unk };
}

interface Options {
  dim?: number;
  bits8?: boolean;
  skip?: (token: string) => boolean;
}

function bag(
  model: Awaited<ReturnType<typeof load>>,
  { dim = model.dim, bits8, skip }: Options = {},
): Embed {
  return (text) => {
    const { ids, tokens } = model.tokenizer.encode(text, { add_special_tokens: false });
    const vector = new Float32Array(dim);
    ids.forEach((id, n) => {
      if (id === model.unk || skip?.(tokens[n]!)) return;
      const row = model.matrix.subarray(id * model.dim, id * model.dim + dim);
      let scale = 0;
      if (bits8) for (const v of row) scale = Math.max(scale, Math.abs(v) / 127);
      for (let i = 0; i < dim; i++)
        vector[i] = vector[i]! + (scale ? Math.round(row[i]! / scale) * scale : row[i]!);
    });
    return normalize(vector);
  };
}

/** Removes what all sentences of a language have in common. */
function centered(embed: Embed): Embed {
  const mean = (lang: Lang) => {
    const vectors = TOPICS.map((t) => embed(t[lang][1], lang));
    return vectors[0]!.map((_, i) => vectors.reduce((sum, v) => sum + v[i]!, 0) / vectors.length);
  };
  const means = { en: mean("en"), de: mean("de") };
  return (text, lang) => normalize(embed(text, lang).map((v, i) => v - means[lang][i]!));
}

/** Related pairs found while at most 1 % (0.1 %) of the unrelated ones are marked. */
function report(name: string, embed: Embed): void {
  const parts: string[] = [];
  for (const [from, to] of [
    ["en", "en"],
    ["de", "de"],
    ["en", "de"],
    ["de", "en"],
  ] as [Lang, Lang][]) {
    const related: number[] = [];
    const unrelated: number[] = [];
    let first = 0;
    const sentences = TOPICS.map((t) => embed(t[to][1], to));
    TOPICS.forEach((t, i) => {
      const phrase = embed(t[from][0], from);
      const scores = sentences.map((s) => cosine(phrase, s));
      scores.forEach((score, j) => (i === j ? related : unrelated).push(score));
      if (scores.indexOf(Math.max(...scores)) === i) first++;
    });
    unrelated.sort((a, b) => b - a);
    const recall = (rate: number) => {
      const threshold = unrelated[Math.floor(unrelated.length * rate)]!;
      return `${related.filter((s) => s > threshold).length}@${threshold.toFixed(2)}`;
    };
    parts.push(`${from}>${to} top1=${first} r1=${recall(0.01)} r0=${recall(0.002)}`);
  }
  console.log("EVAL", name.padEnd(22), parts.join(" | "));
}

it("diagnoses", { timeout: 900_000 }, async () => {
  console.log("topics", TOPICS.length);
  const potion = await load(POTION);
  for (const text of [
    "climate change",
    "Klimawandel",
    "Die Erderwärmung lässt die Gletscher schmelzen.",
  ]) {
    console.log(
      "TOKENS potion",
      text,
      JSON.stringify(potion.tokenizer.encode(text, { add_special_tokens: false }).tokens),
    );
  }
  const stop = (token: string) => {
    const word = token.replace(/^▁|^##/, "").toLowerCase();
    return !/[\p{L}\p{N}]/u.test(word) || STOP_WORDS.en.has(word) || STOP_WORDS.de.has(word);
  };
  const words = (embed: Embed) => {
    const pairs = [
      ["car", "Auto"],
      ["glacier", "Gletscher"],
      ["climate change", "Klimawandel"],
      ["election", "Wahl"],
      ["dog", "Hund"],
      ["taxes", "Steuern"],
    ];
    return pairs
      .map(([a, b]) => `${a}/${b}=${cosine(embed(a!, "en"), embed(b!, "de")).toFixed(2)}`)
      .join(" ");
  };
  console.log("WORDS potion", words(bag(potion)));
  report("potion", bag(potion));
  report("potion nostop", bag(potion, { skip: stop }));
  report("potion centered", centered(bag(potion)));
  report("potion nostop+center", centered(bag(potion, { skip: stop })));
  report("potion 128 int8", bag(potion, { dim: 128, bits8: true }));

  const sts = await load(STS);
  for (const text of [
    "climate change",
    "Klimawandel",
    "Die Erderwärmung lässt die Gletscher schmelzen.",
  ]) {
    console.log(
      "TOKENS sts",
      text,
      JSON.stringify(sts.tokenizer.encode(text, { add_special_tokens: false }).tokens),
    );
  }
  console.log("WORDS sts", words(bag(sts, { dim: 256 })));
  for (const dim of [1024, 512, 256, 128]) report(`sts ${dim}`, bag(sts, { dim }));
  report("sts 256 int8", bag(sts, { dim: 256, bits8: true }));
  report("sts 128 int8", bag(sts, { dim: 128, bits8: true }));
  report("sts 256 int8 nostop", bag(sts, { dim: 256, bits8: true, skip: stop }));

  // Both static models side by side.
  const a = bag(potion, { dim: 128, bits8: true });
  const b = bag(sts, { dim: 128, bits8: true });
  report("potion+sts", (text, lang) =>
    normalize(Float32Array.of(...a(text, lang), ...b(text, lang))),
  );

  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await readFile(
    "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm",
  );
  const stored = new Map<string, Response>();
  const cache = {
    match: async (url: RequestInfo | URL) => stored.get(String(url))?.clone(),
    put: async (url: RequestInfo | URL, response: Response) =>
      void stored.set(String(url), response),
  };
  const mini = await createModel(
    MULTILINGUAL,
    await loadModelFiles(MULTILINGUAL, { cache, fetch }, () => undefined),
  );
  const known = new Map<string, Float32Array>();
  for (const t of TOPICS) {
    for (const text of [...t.en, ...t.de]) known.set(text, (await mini.embed([text]))[0]!);
  }
  report("MiniLM", (text) => known.get(text)!);
});
