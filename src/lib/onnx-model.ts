import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import type { ModelConfig } from "../models/config";
import type { Model } from "./engine";
import type { ModelData } from "./model-store";
import { meanPool } from "./similarity";

/** Runs a sentence embedding model in the ONNX runtime (WASM, on this device). */
export async function createModel(config: ModelConfig, data: ModelData): Promise<Model> {
  const tokenizer = new Tokenizer(data.tokenizer as object, data.tokenizerConfig as object);
  const session = await ort.InferenceSession.create(data.model, {
    executionProviders: ["wasm"],
  });

  return {
    async embed(texts) {
      const encoded = texts.map(
        (text) => tokenizer.encode(text, { truncation: true, max_length: config.maxTokens }).ids,
      );
      const length = Math.max(...encoded.map((ids) => ids.length));
      const ids = new BigInt64Array(texts.length * length).fill(BigInt(config.padId));
      const mask = new BigInt64Array(texts.length * length);
      encoded.forEach((tokens, row) => {
        tokens.forEach((token, i) => {
          ids[row * length + i] = BigInt(token);
          mask[row * length + i] = 1n;
        });
      });

      const shape = [texts.length, length];
      const inputs: Record<string, ort.Tensor> = {
        input_ids: new ort.Tensor("int64", ids, shape),
        attention_mask: new ort.Tensor("int64", mask, shape),
        token_type_ids: new ort.Tensor("int64", new BigInt64Array(ids.length), shape),
      };
      const feeds = Object.fromEntries(session.inputNames.map((name) => [name, inputs[name]!]));
      const output = (await session.run(feeds))[session.outputNames[0]!]!;
      const size = output.dims[2]!;
      return texts.map((_, row) => meanPool(output.data as Float32Array, mask, row, length, size));
    },
  };
}
