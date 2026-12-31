import { MULTILINGUAL, type ModelConfig } from "./config";
import { TEST_MODEL } from "./test-config";

/** The end-to-end tests run a tiny model served by the test server. */
export const MODEL: ModelConfig = import.meta.env.MODE === "e2e" ? TEST_MODEL : MULTILINGUAL;
