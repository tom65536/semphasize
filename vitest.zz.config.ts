import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["test/eval/diagnose.test.ts"], environment: "node" },
});
