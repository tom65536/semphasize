import { expect, profile, setProfiles, stats, test } from "./extension";

interface Runtime {
  runtime: { sendMessage(message: object): Promise<unknown> };
}

const PAGE = "http://127.0.0.1:4173/semantic.html";
const category = (extra: object = {}) =>
  profile("c", "#1971c2", ["vehicle"], {
    mode: "semantic",
    method: "category",
    threshold: 0.5,
    ...extra,
  });

test("marks only the passage of a category", async ({ context, worker, extensionId }) => {
  await setProfiles(worker, [category()]);
  const page = await context.newPage();
  await page.goto(PAGE);

  const mark = page.locator('mark[data-sh-kind="semantic"]');
  await expect(mark).toHaveText(["automobile"]);
  await expect(mark).toHaveCSS("text-decoration-line", "none");
  await expect(mark).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  expect((await stats(worker)).counts.c).toBe(1);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await expect(popup.locator("select.method")).toHaveValue("category");
  await expect(popup.locator("select.threshold")).toHaveValue("0.5");
  await expect(popup.locator("#refine")).toBeHidden();
});

test("loads the category model only when a profile asks for it", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, [profile("l", "#e8590c", ["automobile"])]);
  const page = await context.newPage();
  await page.goto(PAGE);
  await expect(page.locator("mark")).toHaveCount(1);

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  const state = await options.evaluate(() => {
    const { runtime } = (globalThis as unknown as { chrome: Runtime }).chrome;
    const message = { protocolVersion: 1, target: "background", category: true };
    return runtime.sendMessage({ ...message, type: "modelStatus" });
  });
  expect(state).toEqual({ status: "idle" });
});
