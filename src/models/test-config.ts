import type { CategoryConfig, ModelConfig } from "./config";

/** Written by `test/make_test_model.py`, only used by the end-to-end tests. */
export const TEST_MODEL: ModelConfig = {
  id: "test-model",
  baseUrl: "http://127.0.0.1:4173/model/",
  model: {
    path: "model.onnx",
    bytes: 456,
    sha256: "0c4ce4963c33febd4ec87a7bd52cec8bf5d6f613c090c5cda6b8d4bc1eb64a41",
  },
  tokenizer: {
    path: "tokenizer.json",
    bytes: 450,
    sha256: "ceff30ddbe8d6ba4eb9987c36af3a71fe9401659286067e1bc4d46bd6195d3b3",
  },
  tokenizerConfig: {
    path: "tokenizer_config.json",
    bytes: 2,
    sha256: "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a",
  },
  maxTokens: 128,
  padId: 0,
};

export const TEST_CATEGORY_MODEL: CategoryConfig = {
  id: "test-category-model",
  baseUrl: "http://127.0.0.1:4173/model/",
  model: {
    path: "gliner.onnx",
    bytes: 1056,
    sha256: "0fadad802c1a9006053b4fd78eec7b6c905056b99bc1a18d0a3a938dbbd1b9d0",
  },
  tokenizer: {
    path: "gliner_tokenizer.json",
    bytes: 829,
    sha256: "5e4e039c8871dd03ba871782b0d7f6cebded52182fe4fb0c3029997179839abe",
  },
  maxTokens: 512,
  padId: 0,
  maxWidth: 12,
};
