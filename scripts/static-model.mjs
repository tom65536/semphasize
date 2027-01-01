/* global fetch, Buffer, console, URL */
/**
 * Puts the static embedding model into `public/model/static/`, from where it
 * becomes part of the extension package. Weights are never committed.
 */
import { createHash } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { prune } from "./prune.mjs";

const REVISION = "73908c3438cf03b6a01bcb9611d62b23d0726f08";
const BASE = `https://huggingface.co/minishlab/potion-multilingual-128M/resolve/${REVISION}/`;
const SHA256 = {
  "tokenizer.json": "19f1909063da3cfe3bd83a782381f040dccea475f4816de11116444a73e1b6a1",
  "model.safetensors": "14b5eb39cb4ce5666da8ad1f3dc6be4346e9b2d601c073302fa0a31bf7943397",
};
const SOURCE_DIM = 256;
const DIM = 256;
const OUT = new URL("../public/model/static/", import.meta.url);

async function download(path) {
  const response = await fetch(BASE + path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  const data = Buffer.from(await response.arrayBuffer());
  const hash = createHash("sha256").update(data).digest("hex");
  if (hash !== SHA256[path]) throw new Error(`${path}: unexpected content ${hash}`);
  return data;
}

const done = await access(new URL("embeddings.bin", OUT)).then(
  () => true,
  () => false,
);
if (!done) {
  const tokenizer = JSON.parse(await download("tokenizer.json"));
  const weights = await download("model.safetensors");
  const length = Number(weights.readBigUInt64LE(0));
  const { embeddings } = JSON.parse(weights.subarray(8, 8 + length));
  const [from, to] = embeddings.data_offsets.map((offset) => offset + 8 + length);
  // A copy, because a Float32Array has to start at a multiple of four bytes.
  const matrix = new Float32Array(new Uint8Array(weights.subarray(from, to)).buffer);

  const result = prune(tokenizer, matrix, SOURCE_DIM, DIM);
  await mkdir(OUT, { recursive: true });
  // Compressed: the Firefox add-on linter rejects JSON files above 5 MB.
  const json = JSON.stringify(result.tokenizer);
  await writeFile(new URL("tokenizer.json.gz", OUT), gzipSync(json));
  await writeFile(new URL("embeddings.bin", OUT), result.data);
  console.log("Static model:", result.tokenizer.model.vocab.length, "tokens");
}
