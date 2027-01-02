import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import { CATEGORY_MODEL, MODEL, STATIC_MODEL } from "../models";
import { CategoryEngine } from "./category-engine";
import { createGliner } from "./gliner-model";
import { browser } from "./compat";
import { Engine, route } from "./engine";
import { PRECISE_FULL_SCORE, STATIC_FULL_SCORE, staticThreshold } from "./thresholds";
import { loadModelFiles, unzipJson } from "./model-store";
import { createModel } from "./onnx-model";
import { createStaticModel } from "./static-model";
import { VectorCache } from "./vector-cache";

const CACHE_NAME = "semphasize-model";

async function loadStatic() {
  const base = new URL(STATIC_MODEL.baseUrl, browser.runtime.getURL("/"));
  const file = async (name: string): Promise<Response> => {
    const response = await fetch(new URL(name, base));
    if (!response.ok) throw new Error(`Missing model file ${name}`);
    return response;
  };
  const [tokenizer, data] = await Promise.all([
    file("tokenizer.json.gz").then(unzipJson),
    file("embeddings.bin").then((response) => response.arrayBuffer()),
  ]);
  return createStaticModel(tokenizer, data, STATIC_MODEL.dim);
}

/** The engines of this browser: model files and embeddings stay on the device. */
export function createEngine() {
  // Everything is part of the extension package; no code is fetched remotely.
  ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
  ort.env.wasm.numThreads = 1;
  const fast = new Engine({
    modelId: STATIC_MODEL.id,
    load: loadStatic,
    // Static embeddings are cheaper to compute than to look up.
    cache: {
      get: async (keys) => keys.map(() => undefined),
      set: async () => undefined,
      clear: async () => undefined,
    },
    removeModel: async () => undefined,
    threshold: staticThreshold,
    fullScore: STATIC_FULL_SCORE,
  });
  const precise = new Engine({
    modelId: MODEL.id,
    fullScore: PRECISE_FULL_SCORE,
    async load(onProgress) {
      const cache = await caches.open(CACHE_NAME);
      const data = await loadModelFiles(
        MODEL,
        { cache, fetch: fetch.bind(globalThis) },
        onProgress,
      );
      return createModel(MODEL, data);
    },
    cache: new VectorCache(),
    removeModel: async () => void (await caches.delete(CACHE_NAME)),
  });
  const category = new CategoryEngine(async (onProgress) => {
    const cache = await caches.open(CACHE_NAME);
    const storage = { cache, fetch: fetch.bind(globalThis) };
    const data = await loadModelFiles(CATEGORY_MODEL, storage, onProgress);
    return createGliner(CATEGORY_MODEL, data);
  });
  return route(fast, precise, category);
}
