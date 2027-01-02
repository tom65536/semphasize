import {
  BUNDLED_MULTILINGUAL,
  MULTILINGUAL,
  STATIC,
  type ModelConfig,
  type StaticConfig,
} from "./config";
import { TEST_MODEL } from "./test-config";

/** The end-to-end tests run a tiny model served by the test server. */
export const MODEL: ModelConfig =
  import.meta.env.MODE === "e2e"
    ? TEST_MODEL
    : import.meta.env.MODE === "firefox"
      ? BUNDLED_MULTILINGUAL
      : MULTILINGUAL;

export const STATIC_MODEL: StaticConfig =
  import.meta.env.MODE === "e2e"
    ? { id: "test-static", baseUrl: "http://127.0.0.1:4173/model/static/", dim: 4 }
    : STATIC;
