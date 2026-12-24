import { describe, expect, it, vi } from "vitest";

vi.mock("webextension-polyfill", () => ({
  default: {
    runtime: {
      getManifest: vi.fn(() => ({ name: "Semphasize", version: "0.1.0" })),
    },
  },
}));

import { browser } from "./compat";

describe("browser compatibility", () => {
  it("exposes a normalized browser API", () => {
    expect(browser).toBeDefined();
    expect(browser.runtime.getManifest()).toMatchObject({
      name: "Semphasize",
      version: "0.1.0",
    });
  });
});
