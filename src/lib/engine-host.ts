import * as ort from "onnxruntime-web/wasm";
import wasmUrl from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
import mjsUrl from "onnxruntime-web/ort-wasm-simd-threaded.mjs?url";
import { MODEL } from "../models";
import { Engine } from "./engine";
import { loadModelFiles } from "./model-store";
import { createModel } from "./onnx-model";
import { VectorCache } from "./vector-cache";

const CACHE_NAME = "semphasize-model";

/** The engine of this browser: model files and embeddings stay on the device. */
export function createEngine(): Engine {
  // Everything is part of the extension package; no code is fetched remotely.
  ort.env.wasm.wasmPaths = { wasm: wasmUrl, mjs: mjsUrl };
  ort.env.wasm.numThreads = 1;
  return new Engine({
    modelId: MODEL.id,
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
}
