export interface ModelFile {
  path: string;
  /** Lower-case hex; the download is rejected if it differs. */
  sha256: string;
  bytes: number;
}

export interface ModelConfig {
  id: string;
  baseUrl: string;
  model: ModelFile;
  tokenizer: ModelFile;
  tokenizerConfig: ModelFile;
  maxTokens: number;
  padId: number;
}

const ID = "Xenova/paraphrase-multilingual-MiniLM-L12-v2";
const REVISION = "2c4055b12046f11709e9df2c122e59ffbdc2f900";

export const MULTILINGUAL: ModelConfig = {
  id: `${ID}@${REVISION}:q8`,
  baseUrl: `https://huggingface.co/${ID}/resolve/${REVISION}/`,
  model: { path: "onnx/model_quantized.onnx", sha256: "", bytes: 118_000_000 },
  tokenizer: {
    path: "tokenizer.json",
    sha256: "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441",
    bytes: 17_100_000,
  },
  tokenizerConfig: { path: "tokenizer_config.json", sha256: "", bytes: 496 },
  maxTokens: 128,
  padId: 1,
};
