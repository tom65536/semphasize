/* global fetch, Buffer, console */
// Temporary: prints the SHA-256 of the pinned model files (run in CI).
import { createHash } from "node:crypto";

const base =
  "https://huggingface.co/Xenova/paraphrase-multilingual-MiniLM-L12-v2/resolve/2c4055b12046f11709e9df2c122e59ffbdc2f900/";
for (const path of ["onnx/model_quantized.onnx", "tokenizer.json", "tokenizer_config.json"]) {
  const response = await fetch(base + path);
  const data = Buffer.from(await response.arrayBuffer());
  console.log(response.status, path, data.length, createHash("sha256").update(data).digest("hex"));
}
