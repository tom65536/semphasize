import type { ModelConfig, ModelFile } from "../models/config";
import { toHex } from "./vector-cache";

export interface ModelData {
  model: Uint8Array;
  tokenizer: unknown;
  tokenizerConfig: unknown;
}

export class IntegrityError extends Error {}

/** The parts of the Cache API and `fetch` that are used here. */
export interface Storage {
  cache: Pick<Cache, "match" | "put">;
  fetch: typeof fetch;
}

async function download(
  url: string,
  file: ModelFile,
  storage: Storage,
  onBytes: (bytes: number) => void,
): Promise<ArrayBuffer> {
  const response = await storage.fetch(url, { credentials: "omit" });
  if (!response.ok || !response.body) throw new Error(`Download failed: ${response.status}`);
  const parts: BlobPart[] = [];
  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.byteLength);
  }
  const data = await new Blob(parts).arrayBuffer();
  const hash = toHex(await crypto.subtle.digest("SHA-256", data));
  if (hash !== file.sha256) throw new IntegrityError(`Unexpected content of ${file.path}`);
  return data;
}

export async function unzipJson(response: Response): Promise<unknown> {
  const stream = response.body!.pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).json();
}

/** Reads the files of a model that is part of the extension package. */
export async function loadBundledFiles(
  config: ModelConfig,
  base: string,
  fetchFile: typeof fetch,
): Promise<ModelData> {
  const read = async (path: string): Promise<Response> => {
    const response = await fetchFile(new URL(config.baseUrl + path, base));
    if (!response.ok) throw new Error(`Missing model file ${path}`);
    return response;
  };
  const parts = Math.ceil(config.model.bytes / config.partBytes!);
  const [model, tokenizer, tokenizerConfig] = await Promise.all([
    Promise.all(
      Array.from({ length: parts }, (_, i) =>
        read(`${config.model.path}.part${i}`).then((response) => response.arrayBuffer()),
      ),
    ).then((data) => new Blob(data).arrayBuffer()),
    read(`${config.tokenizer.path}.gz`).then(unzipJson),
    read(config.tokenizerConfig.path).then((response) => response.json()),
  ]);
  return { model: new Uint8Array(model), tokenizer, tokenizerConfig };
}

/** Returns the model files, downloading and verifying those that are missing. */
export async function loadModelFiles(
  config: ModelConfig,
  storage: Storage,
  onProgress: (fraction: number) => void,
): Promise<ModelData> {
  const files = [config.model, config.tokenizer, config.tokenizerConfig];
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  let done = 0;
  const advance = (bytes: number): void => onProgress(Math.min((done += bytes) / total, 1));

  const [model, tokenizer, tokenizerConfig] = await Promise.all(
    files.map(async (file) => {
      const url = config.baseUrl + file.path;
      const cached = await storage.cache.match(url);
      if (cached) {
        advance(file.bytes);
        return cached.arrayBuffer();
      }
      const data = await download(url, file, storage, advance);
      // Only verified content is ever stored.
      await storage.cache.put(url, new Response(data));
      return data;
    }),
  );
  const json = (data: ArrayBuffer): unknown => JSON.parse(new TextDecoder().decode(data));
  return {
    model: new Uint8Array(model!),
    tokenizer: json(tokenizer!),
    tokenizerConfig: json(tokenizerConfig!),
  };
}
