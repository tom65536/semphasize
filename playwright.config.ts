import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "test/e2e",
  workers: 1,
  timeout: 30_000,
  webServer: { command: "node test/serve.mjs", url: "http://127.0.0.1:4173/basic.html" },
});
