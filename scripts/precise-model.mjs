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
    // Compressed: the Firefox add-on linter rejects JSON files above 5 MB.
    const packed = file === config.tokenizer;
    await writeFile(
      new URL(file.path + (packed ? ".gz" : ""), OUT),
      packed ? gzipSync(data) : data,
    );
  }
  console.log("Model for refining written");
}
