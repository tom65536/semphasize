import {
  GLINER_SMALL,
  MULTILINGUAL,
  STATIC,
  type CategoryConfig,
  type ModelConfig,
  type StaticConfig,
} from "./config";
import { TEST_CATEGORY_MODEL, TEST_MODEL } from "./test-config";

/** The end-to-end tests run a tiny model served by the test server. */
export const MODEL: ModelConfig = import.meta.env.MODE === "e2e" ? TEST_MODEL : MULTILINGUAL;

export const STATIC_MODEL: StaticConfig =
  import.meta.env.MODE === "e2e"
    ? { id: "test-static", baseUrl: "http://127.0.0.1:4173/model/static/", dim: 4 }
    : STATIC;

export const CATEGORY_MODEL: CategoryConfig =
  import.meta.env.MODE === "e2e" ? TEST_CATEGORY_MODEL : GLINER_SMALL;
