/* global fetch, Buffer, console, URL */
/**
 * Puts the model for refining into `model-firefox/`, from where it becomes part
 * of the Firefox package only. Weights are never committed.
 */
import { createHash } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const config = JSON.parse(
  await readFile(new URL("../src/models/multilingual.json", import.meta.url), "utf8"),
);
const BASE = `https://huggingface.co/${config.name}/resolve/${config.revision}/`;
const OUT = new URL("../model-firefox/model/precise/", import.meta.url);

const done = await access(new URL("tokenizer.json.gz", OUT)).then(
  () => true,
  () => false,
);
if (!done) {
  await mkdir(new URL("onnx/", OUT), { recursive: true });
  // The tokenizer last: its presence says that all files are complete.
  for (const file of [config.model, config.tokenizerConfig, config.tokenizer]) {
    const response = await fetch(BASE + file.path);
    if (!response.ok) throw new Error(`${file.path}: ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    const hash = createHash("sha256").update(data).digest("hex");
    if (hash !== file.sha256) throw new Error(`${file.path}: unexpected content ${hash}`);
    if (file === config.model) {
      // Cut into parts: the Firefox add-on linter rejects files above 100 MB.
      for (let i = 0; i * config.partBytes < data.length; i++) {
        const part = data.subarray(i * config.partBytes, (i + 1) * config.partBytes);
        await writeFile(new URL(`${file.path}.part${i}`, OUT), part);
      }
    } else if (file === config.tokenizer) {
      // Compressed: the linter rejects JSON files above 5 MB.
      await writeFile(new URL(`${file.path}.gz`, OUT), gzipSync(data));
    } else await writeFile(new URL(file.path, OUT), data);
  }
  console.log("Model for refining written");
}
