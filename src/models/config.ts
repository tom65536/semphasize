import multilingual from "./multilingual.json";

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
  tokenizerConfig?: ModelFile;
  maxTokens: number;
  padId: number;
}

export interface StaticConfig {
  id: string;
  /** Relative to the extension: the files are part of the package. */
  baseUrl: string;
  dim: number;
}

/** Written by `scripts/static-model.mjs`. */
export const STATIC: StaticConfig = {
  id: "potion-multilingual-128M@73908c3:en-de-256-int8",
  baseUrl: "model/static/",
  dim: 256,
};

const ID = multilingual.name;

export const MULTILINGUAL: ModelConfig = {
  id: `${ID}@${multilingual.revision}:q8`,
  baseUrl: `https://huggingface.co/${ID}/resolve/${multilingual.revision}/`,
  model: multilingual.model,
  tokenizer: multilingual.tokenizer,
  tokenizerConfig: multilingual.tokenizerConfig,
  maxTokens: 128,
  padId: 1,
};

export interface CategoryConfig extends ModelConfig {
  /** Longest span, in words, that the model scores. */
  maxWidth: number;
}

const GLINER = "DakeraAI/gliner-x-small-int8";
const GLINER_REVISION = "7e6f3576eabdac2c8019585d77307d16172bf90c";

/** GLiNER (knowledgator/gliner-x-small, Apache 2.0) with weights in 8 bit. */
export const GLINER_SMALL: CategoryConfig = {
  id: `${GLINER}@${GLINER_REVISION}`,
  baseUrl: `https://huggingface.co/${GLINER}/resolve/${GLINER_REVISION}/`,
  model: {
    path: "onnx/model.onnx",
    sha256: "2f6f0a848f9210d0fb7c30f1b35a952509afa198edf872aaab7f19527a33cede",
    bytes: 189_232_968,
  },
  tokenizer: {
    path: "tokenizer.json",
    sha256: "fa84928bec4c38fdf40a153724857ba1ba86aa3789d9801251bed82c8eaa033d",
    bytes: 16_335_039,
  },
  maxTokens: 512,
  padId: 0,
  maxWidth: 12,
};
