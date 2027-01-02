import { Tokenizer } from "@huggingface/tokenizers";
import * as ort from "onnxruntime-web/wasm";
import type { CategoryConfig } from "../models/config";
import type { CategoryModel } from "./category-engine";
import { buildPrompt, decodeSpans, splitWords, type Encoder } from "./gliner";
import type { ModelData } from "./model-store";

/** Runs a span based GLiNER model in the ONNX runtime (WASM, on this device). */
export async function createGliner(
  config: CategoryConfig,
  data: ModelData,
): Promise<CategoryModel> {
  const tokenizer = new Tokenizer(data.tokenizer as object, data.tokenizerConfig as object);
  const added = (data.tokenizer as { added_tokens: { id: number; content: string }[] })
    .added_tokens;
  const special = (content: string): number => {
    const token = added.find((other) => other.content === content);
    if (!token) throw new Error(`Tokenizer without ${content}`);
    return token.id;
  };
  const encoder: Encoder = {
    encode: (word) => tokenizer.encode(word, { add_special_tokens: false }).ids,
    entity: special("<<ENT>>"),
    separator: special("<<SEP>>"),
    end: special("</s>"),
    maxTokens: config.maxTokens,
  };
  const session = await ort.InferenceSession.create(data.model, {
    executionProviders: ["wasm"],
  });
  const width = config.maxWidth;
  const int = (values: readonly number[], dims: number[]): ort.Tensor =>
    new ort.Tensor("int64", BigInt64Array.from(values, BigInt), dims);

  return {
    async find(text, labels, threshold) {
      const words = splitWords(text);
      const prompt = buildPrompt(encoder, labels, words);
      const count = prompt.words;
      if (count === 0 || labels.length === 0) return [];
      const spans: number[] = [];
      const valid = new Uint8Array(count * width);
      for (let first = 0; first < count; first++) {
        for (let length = 0; length < width; length++) {
          spans.push(first, first + length);
          valid[first * width + length] = first + length < count ? 1 : 0;
        }
      }
      const shape = [1, prompt.ids.length];
      const inputs: Record<string, ort.Tensor> = {
        input_ids: int(prompt.ids, shape),
        attention_mask: int(
          prompt.ids.map(() => 1),
          shape,
        ),
        words_mask: int(prompt.wordMask, shape),
        text_lengths: int([count], [1, 1]),
        span_idx: int(spans, [1, count * width, 2]),
        span_mask: new ort.Tensor("bool", valid, [1, count * width]),
      };
      const feeds = Object.fromEntries(session.inputNames.map((name) => [name, inputs[name]!]));
      const output = (await session.run(feeds))[session.outputNames[0]!]!;
      const logits = output.data as Float32Array;
      return decodeSpans(logits, words, count, width, labels.length, threshold);
    },
  };
}
