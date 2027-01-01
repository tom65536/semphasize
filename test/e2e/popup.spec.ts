import { readFile } from "node:fs/promises";
import { expect, FIXTURE, profile, setProfiles, stats, test } from "./extension";

test("creates a profile in the popup and highlights the page", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, []);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await popup.getByRole("button", { name: "Add profile" }).click();
  await popup.locator("textarea").fill("bananas\nmissing");
  await expect(page.locator("mark")).toHaveText("Bananas");

  // Reload the popup while the fixture is the active tab, as with a real popup.
  await page.bringToFront();
  await popup.reload();
  await expect(popup.locator(".hits")).toHaveText("Hits: 1");

  await popup.getByLabel("Enabled").uncheck();
  await expect(page.locator("mark")).toHaveCount(0);
  await popup.getByRole("button", { name: "Delete" }).click();
  await expect(popup.locator("li")).toHaveCount(0);
});

test("shows alerts on the toolbar icon", async ({ context, worker }) => {
  await setProfiles(worker, [
    profile("a", "#e8590c", ["bananas"], { alert: "hit" }),
    profile("b", "#1971c2", ["kiwi"], { alert: "noHit", priority: 1 }),
    profile("c", "#2f9e44", ["kiwi"], { alert: "hit", priority: 2 }),
  ]);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  await expect
    .poll(() =>
      worker.evaluate(async () => {
        const api = (
          globalThis as unknown as {
            chrome: {
              tabs: { query(filter: object): Promise<{ id: number }[]> };
              action: { getBadgeText(details: object): Promise<string> };
            };
          }
        ).chrome;
        const [tab] = await api.tabs.query({ active: true, lastFocusedWindow: true });
        return api.action.getBadgeText({ tabId: tab!.id });
      }),
    )
    .toBe("2");
});

test("shows scroll bar markers that jump to the hit", async ({ context, worker }) => {
  await setProfiles(worker, [profile("a", "#e8590c", ["needle"])]);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  await page.evaluate(() => {
    const filler = "<p>hay</p>".repeat(100);
    document.body.innerHTML = `<p>needle</p>${filler}<p>needle</p>${filler}`;
  });
  const markers = page.locator("semphasize-markers > div");
  await expect(markers).toHaveCount(2);
  await markers.nth(1).click();
  await expect(page.locator("mark").nth(1)).toBeInViewport();
});

test("exports and imports profiles", async ({ context, worker, extensionId }) => {
  await setProfiles(worker, [profile("a", "#e8590c", ["bananas"])]);
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export as JSON" }).click();
  const file = await readFile(await (await download).path(), "utf8");
  expect(file).toContain('"bananas"');

  await setProfiles(worker, []);
  page.on("dialog", (dialog) => void dialog.accept());
  const upload = (content: string) =>
    page.locator("#import").setInputFiles({
      name: "profiles.json",
      mimeType: "application/json",
      buffer: Buffer.from(content),
    });
  await upload(file);
  await expect(page.locator("#status")).toHaveText("Imported 1 profiles.");
  await upload("{}");
  await expect(page.locator("#status")).toContainText("unchanged");
});

test("shows syntax errors and hints, other lines keep working", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, [profile("a", "#e8590c", [])]);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await popup.locator("textarea").fill("(apple\nbananas\nc++");
  await expect(popup.locator(".problems li")).toHaveText([
    "Line 1, position 1: bracket not matched",
    "Line 3: Symbols are ignored. To search for them use /c\\+\\+/",
  ]);
  await expect(page.locator("mark")).toHaveText("Bananas");
});

test("migrates plain terms of an older version", async ({ context, worker, extensionId }) => {
  await worker.evaluate(async () => {
    const api = (
      globalThis as unknown as {
        chrome: { storage: { local: { set(items: object): Promise<void> } } };
      }
    ).chrome;
    const old = {
      id: "a",
      color: "#e8590c",
      terms: ["C++", "Bananas are"],
      mode: "literal",
      stemming: false,
      caseSensitive: false,
      threshold: 0.55,
      enabled: true,
      priority: 0,
      alert: "off",
    };
    await api.storage.local.set({ semphasize: { schemaVersion: 2, profiles: [old] } });
  });
  const page = await context.newPage();
  await page.goto(FIXTURE);
  await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", "<p>C++ and C</p>"));
  await expect(page.locator("mark")).toHaveText(["Bananas", "are", "C++"]);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await expect(popup.locator("textarea")).toHaveValue("/C\\+\\+/\nBananas are");
});

test("an eraser takes away hits and their count until it gets a color again", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, [
    profile("a", "#e8590c", ["apple"]),
    profile("b", "#1971c2", ["bananas"], { priority: 1 }),
  ]);
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4173/basic.html");
  const marks = page.locator("mark[data-sh-profile]");
  const erased = page.locator('mark[data-sh-profile="a"]');
  await expect(erased).not.toHaveCount(0);
  const before = await marks.count();

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  const second = popup.locator("li").nth(1);
  await second.locator("textarea").fill("apple");
  await second.getByRole("button", { name: "Eraser" }).click();

  // The second profile now erases everything the first one finds.
  await page.bringToFront();
  await expect(marks).toHaveCount(0);
  await expect.poll(async () => (await stats(worker)).counts.a).toBe(0);
  expect((await stats(worker)).counts.b).toBeGreaterThan(0);

  await second.locator("button.preset").first().click();
  await expect.poll(() => marks.count()).toBeGreaterThan(0);
  expect(before).toBeGreaterThan(0);
});
