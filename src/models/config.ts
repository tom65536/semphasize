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

export interface StaticConfig {
  id: string;
  /** Relative to the extension: the files are part of the package. */
  baseUrl: string;
  dim: number;
}

/** Written by `scripts/static-model.mjs`. */
export const STATIC: StaticConfig = {
  id: "potion-multilingual-128M@73908c3:en-de-128-int8",
  baseUrl: "model/static/",
  dim: 128,
};

export const MULTILINGUAL: ModelConfig = {
  id: `${ID}@${REVISION}:q8`,
  baseUrl: `https://huggingface.co/${ID}/resolve/${REVISION}/`,
  model: {
    path: "onnx/model_quantized.onnx",
    sha256: "66fc00f5f29afcaff34092e1bdd20008ca3918265a82fb9695a551e510cc4ebc",
    bytes: 118_308_126,
  },
  tokenizer: {
    path: "tokenizer.json",
    sha256: "b60b6b43406a48bf3638526314f3d232d97058bc93472ff2de930d43686fa441",
    bytes: 17_082_913,
  },
  tokenizerConfig: {
    path: "tokenizer_config.json",
    sha256: "3f5961b9ac86288cccdb97f32fb848d6187c78e1603958c53f3ea1f296b7d8a2",
    bytes: 496,
  },
  maxTokens: 128,
  padId: 1,
};
