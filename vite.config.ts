import { crx } from "@crxjs/vite-plugin";
import { defineConfig } from "vite";
import manifest from "./manifest.json";

/** Firefox has no extension service workers and needs an add-on id. */
const firefoxManifest = {
  ...manifest,
  background: { scripts: [manifest.background.service_worker], type: "module" },
  browser_specific_settings: {
    gecko: {
      id: "semphasize@tom65536.github.io",
      strict_min_version: "128.0",
      data_collection_permissions: { required: ["none"] },
    },
  },
};

export default defineConfig(({ mode }) => {
  const firefox = mode === "firefox";
  return {
    plugins: [
      firefox ? crx({ manifest: firefoxManifest as never, browser: "firefox" }) : crx({ manifest }),
    ],
    build: {
      target: "es2022",
      outDir: firefox ? "dist-firefox" : "dist",
    },
  };
});
