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
  tokenizerConfig: ModelFile;
  maxTokens: number;
  padId: number;
  /** Part of the extension package: nothing is downloaded. */
  bundled?: boolean;
  /** A bundled model is cut into files of at most this size. */
  partBytes?: number;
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

/**
 * The same model inside the Firefox package, written and verified by
 * `scripts/precise-model.mjs`. The tokenizer is compressed there.
 */
export const BUNDLED_MULTILINGUAL: ModelConfig = {
  ...MULTILINGUAL,
  baseUrl: "model/precise/",
  bundled: true,
  partBytes: multilingual.partBytes,
};
