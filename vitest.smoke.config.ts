import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["test/zz-diagnose.test.ts"], environment: "node" },
});
