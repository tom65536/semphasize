import { crx } from "@crxjs/vite-plugin";
import { cp } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";
import manifest from "./manifest.json";

const { side_panel: sidePanel, ...common } = manifest;

/** Firefox has no extension service workers and needs an add-on id. */
const firefoxManifest = {
  ...common,
  // Firefox has no offscreen documents; its background page runs the model.
  permissions: manifest.permissions.filter(
    (permission) => permission !== "offscreen" && permission !== "sidePanel",
  ),
  sidebar_action: {
    default_panel: sidePanel.default_path,
    default_icon: manifest.icons["32"],
    default_title: "Semphasize",
    open_at_install: false,
  },
  background: { scripts: ["src/background/firefox.ts"], type: "module" },
  browser_specific_settings: {
    gecko: {
      id: "semphasize@tom65536.github.io",
      strict_min_version: "128.0",
      data_collection_permissions: { required: ["none"] },
    },
  },
};

/** Only Firefox gets the model for refining in its package. */
const bundleModel: Plugin = {
  name: "bundle-model",
  async writeBundle(options) {
    await cp("model-firefox", options.dir!, { recursive: true });
  },
};

export default defineConfig(({ mode }) => {
  const firefox = mode === "firefox";
  const e2e = mode === "e2e";
  return {
    plugins: [
      firefox ? crx({ manifest: firefoxManifest as never, browser: "firefox" }) : crx({ manifest }),
      firefox && bundleModel,
    ],
    build: {
      target: "es2022",
      outDir: firefox ? "dist-firefox" : e2e ? "dist-e2e" : "dist",
      // The offscreen page is opened by code, so the manifest does not name it.
      rollupOptions: {
        input: (firefox
          ? { sidebar: sidePanel.default_path }
          : { offscreen: "src/offscreen/index.html" }) as Record<string, string>,
      },
    },
  };
});
