/** Temporary: does the chosen model run in onnxruntime-web, and how fast? */
import { Tokenizer } from "@huggingface/tokenizers";
import { createHash } from "node:crypto";
import * as ort from "onnxruntime-web";
import { it } from "vitest";
import { buildPrompt, decodeSpans, splitWords } from "../src/lib/gliner";

const NAME = "DakeraAI/gliner-x-small-int8";

it("probes GLiNER", { timeout: 900_000 }, async () => {
  const info = (await (await fetch(`https://huggingface.co/api/models/${NAME}`)).json()) as {
    sha: string;
    siblings: { rfilename: string }[];
  };
  console.log("revision", info.sha, info.siblings.map((s) => s.rfilename).join(" "));
  const base = `https://huggingface.co/${NAME}/resolve/${info.sha}/`;
  const file = async (path: string): Promise<Buffer> => {
    const response = await fetch(base + path);
    if (!response.ok) throw new Error(`${path}: ${response.status}`);
    const data = Buffer.from(await response.arrayBuffer());
    console.log("file", path, data.length, createHash("sha256").update(data).digest("hex"));
    return data;
  };
  const config = JSON.parse((await file("gliner_config.json")).toString());
  console.log("config", JSON.stringify({ ...config, encoder_config: undefined }));
  const json = JSON.parse((await file("tokenizer.json")).toString());
  const optional = info.siblings.some((s) => s.rfilename === "tokenizer_config.json")
    ? JSON.parse((await file("tokenizer_config.json")).toString())
    : {};
  const tokenizer = new Tokenizer(json, optional);
  const added = json.added_tokens as { id: number; content: string }[];
  console.log("added", JSON.stringify(added.map((t) => [t.id, t.content])));
  const id = (content: string): number => added.find((t) => t.content === content)!.id;
  const encoder = {
    encode: (word: string) => tokenizer.encode(word, { add_special_tokens: false }).ids,
    entity: id("<<ENT>>"),
    separator: id("<<SEP>>"),
    end: id("</s>"),
    maxTokens: 512,
  };

  const model = await file("onnx/model.onnx");
  ort.env.wasm.numThreads = 1;
  let started = performance.now();
  const session = await ort.InferenceSession.create(new Uint8Array(model), {
    executionProviders: ["wasm"],
  });
  console.log("session ms", Math.round(performance.now() - started));
  console.log("inputs", session.inputNames.join(" "), "outputs", session.outputNames.join(" "));

  const labels = ["Person", "Organisation", "Ort", "chemical compound"];
  const texts = [
    "Angela Merkel besuchte am Dienstag das Werk von Siemens in München.",
    "Marie Curie isolated radium chloride at the University of Paris.",
    "Aspirin, also called acetylsalicylic acid, was first made by Bayer.",
  ];
  const width: number = config.max_width;
  for (let round = 0; round < 3; round++) {
    started = performance.now();
    for (const text of texts) {
      const words = splitWords(text);
      const prompt = buildPrompt(encoder, labels, words);
      const n = prompt.words;
      const int = (values: number[], dims: number[]) =>
        new ort.Tensor("int64", BigInt64Array.from(values, BigInt), dims);
      const spans: number[] = [];
      const valid: number[] = [];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < width; j++) {
          spans.push(i, i + j);
          valid.push(i + j < n ? 1 : 0);
        }
      }
      const inputs: Record<string, ort.Tensor> = {
        input_ids: int(prompt.ids, [1, prompt.ids.length]),
        attention_mask: int(
          prompt.ids.map(() => 1),
          [1, prompt.ids.length],
        ),
        words_mask: int(prompt.wordMask, [1, prompt.ids.length]),
        text_lengths: int([n], [1, 1]),
        span_idx: int(spans, [1, n * width, 2]),
        span_mask: new ort.Tensor("bool", Uint8Array.from(valid), [1, n * width]),
      };
      const feeds = Object.fromEntries(session.inputNames.map((name) => [name, inputs[name]!]));
      const output = (await session.run(feeds))[session.outputNames[0]!]!;
      if (round === 0) {
        console.log("dims", output.dims.join("x"));
        const found = decodeSpans(output.data as Float32Array, words, n, width, labels.length, 0.5);
        console.log(
          text,
          JSON.stringify(
            found.map((e) => [text.slice(e.start, e.end), labels[e.label], e.score.toFixed(2)]),
          ),
        );
      }
    }
    console.log("ms per sentence", Math.round((performance.now() - started) / texts.length));
  }
});
