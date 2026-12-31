import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(eslint.configs.recommended, ...tseslint.configs.recommended, {
  ignores: ["dist/**", "dist-firefox/**", "dist-e2e/**", "node_modules/**", "test-results/**"],
});
