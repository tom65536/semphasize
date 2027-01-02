/* eslint-disable no-empty-pattern -- Playwright fixtures require the destructuring */
import { test as base, chromium, type BrowserContext, type Worker } from "@playwright/test";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../../dist-e2e", import.meta.url));

export const FIXTURE = "http://127.0.0.1:4173/basic.html";

export const test = base.extend<{ context: BrowserContext; worker: Worker; extensionId: string }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium",
      args: [`--disable-extensions-except=${dist}`, `--load-extension=${dist}`],
    });
    await use(context);
    await context.close();
  },
  worker: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    // Wait for the seed profile, so that it cannot overwrite test data.
    await worker.evaluate(async () => {
      const api = (globalThis as unknown as { chrome: ChromeStorage }).chrome;
      while (!(await api.storage.local.get("semphasize")).semphasize) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    });
    await use(worker);
  },
  extensionId: async ({ worker }, use) => {
    await use(new URL(worker.url()).host);
  },
});

interface ChromeStorage {
  storage: {
    local: {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
  };
}

export async function setProfiles(worker: Worker, profiles: object[]): Promise<void> {
  await worker.evaluate(async (list) => {
    const api = (globalThis as unknown as { chrome: ChromeStorage }).chrome;
    await api.storage.local.set({ semphasize: { schemaVersion: 6, profiles: list } });
  }, profiles);
}

export function profile(id: string, color: string, terms: string[], extra: object = {}): object {
  return {
    id,
    color,
    terms,
    mode: "literal",
    method: "similarity",
    stemming: false,
    caseSensitive: false,
    threshold: 0.45,
    enabled: true,
    priority: 0,
    alert: "off",
    eraser: false,
    ...extra,
  };
}

export { expect } from "@playwright/test";

interface ChromeTabs {
  tabs: {
    query(filter: object): Promise<{ id: number }[]>;
    sendMessage(tabId: number, message: object): Promise<unknown>;
  };
}

/** Asks the content script of the active tab for its statistics. */
export async function stats(
  worker: Worker,
): Promise<{ counts: Record<string, number>; scanMs: number }> {
  return worker.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: ChromeTabs }).chrome;
    const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
    return api.tabs.sendMessage(tab!.id, { protocolVersion: 1, type: "getStats" });
  }) as Promise<{ counts: Record<string, number>; scanMs: number }>;
}
