/* global fetch, Buffer, console */
// Temporary: describes the static model (run in CI).
import { createHash } from "node:crypto";

const base =
  "https://huggingface.co/minishlab/potion-multilingual-128M/resolve/73908c3438cf03b6a01bcb9611d62b23d0726f08/";
const get = async (path) => {
  const data = Buffer.from(await (await fetch(base + path)).arrayBuffer());
  console.log("FILE", path, data.length, createHash("sha256").update(data).digest("hex"));
  return data;
};
console.log("CONFIG", String(await get("config.json")));
console.log("MODULES", String(await get("modules.json")));
console.log("TOKCONF", String(await get("tokenizer_config.json")).slice(0, 1500));
console.log("README", String(await get("README.md")).slice(0, 2500));
const t = JSON.parse(await get("tokenizer.json"));
const m = t.model;
const vocab = Array.isArray(m.vocab) ? m.vocab : Object.entries(m.vocab);
console.log("TYPE", m.type, "VOCAB", vocab.length, "UNK", m.unk_id ?? m.unk_token);
console.log("NORM", JSON.stringify(t.normalizer).slice(0, 300));
console.log("PRE", JSON.stringify(t.pre_tokenizer));
console.log("POST", JSON.stringify(t.post_processor).slice(0, 300));
console.log("ADDED", JSON.stringify(t.added_tokens.slice(0, 8)));
console.log("SAMPLE", JSON.stringify([...vocab.slice(0, 40), ...vocab.slice(1000, 1030)]));
const latin = vocab.filter(([token]) =>
  /^[\p{Script=Latin}\p{Script=Common}\p{M}▁#]*$/u.test(token),
);
console.log("LATIN", latin.length);
const weights = await get("model.safetensors");
const length = Number(weights.readBigUInt64LE(0));
console.log("HEADER", String(weights.subarray(8, 8 + length)));
