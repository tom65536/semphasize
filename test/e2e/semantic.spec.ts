import { expect, profile, setProfiles, stats, test } from "./extension";

const PAGE = "http://127.0.0.1:4173/semantic.html";
const semantic = (terms: string[]) => profile("s", "#1971c2", terms, { mode: "semantic" });

test("marks sentences with synonyms by a background color only", async ({ context, worker }) => {
  await setProfiles(worker, [semantic(["car"])]);
  const page = await context.newPage();
  await page.goto(PAGE);

  const mark = page.locator('mark[data-sh-kind="semantic"]');
  await expect(mark).toHaveText([
    "The new automobile is really very fast today.",
    "A heavy truck was parked in front of the house.",
  ]);
  await expect(mark.first()).toHaveCSS("text-decoration-line", "none");
  await expect(mark.first()).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(mark.first()).toHaveCSS("font-weight", "400");
  expect((await stats(worker)).counts.s).toBe(2);
});

test("layers literal hits on top of semantic ones", async ({ context, worker }) => {
  await setProfiles(worker, [
    semantic(["cat"]),
    profile("l", "#e8590c", ["chair"], { priority: 1 }),
  ]);
  const page = await context.newPage();
  await page.goto(PAGE);

  const both = page.locator('mark[data-sh-kind="literal semantic"]');
  await expect(both).toHaveText("chair");
  await expect(both).toHaveCSS("text-decoration-line", "underline");
  await expect(page.locator("mark[data-sh-semantic-profile]")).toHaveCount(3);
  await expect(page.locator("#cat")).toHaveText("A small kitten was sleeping on the warm chair.");
});

test("offers refining and mode options in the popup", async ({ context, worker, extensionId }) => {
  await setProfiles(worker, [semantic(["car"])]);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);

  await expect(popup.locator("#refine")).toBeVisible();
  await expect(popup.locator("#model")).toBeHidden();
  await expect(popup.locator("select.threshold")).toHaveValue("0.45");
  await popup.locator("select.mode").selectOption("literal");
  await expect(popup.locator("#refine")).toBeHidden();
  await expect(popup.getByText("Stemming")).toBeVisible();
});

test("marks keywords only when enabled in the settings", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, []);
  const page = await context.newPage();
  await page.goto(PAGE);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/src/options/index.html`);
  await expect(page.locator("mark")).toHaveCount(0);

  await options.getByLabel("Highlight keywords of the page").check();
  const mark = page.locator('#keyword mark[data-sh-kind="keyword"]');
  await expect(mark.first()).toHaveText("Solar panels");
  await expect(mark.first()).toHaveCSS("font-weight", "700");
  await expect(mark.first()).toHaveCSS("text-transform", "none");

  await options.getByLabel("All caps").check();
  await expect(mark.first()).toHaveCSS("text-transform", "uppercase");
});

test("marks with static embeddings first and refines on request", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, [semantic(["car"])]);
  const page = await context.newPage();
  await page.goto(PAGE);
  const marks = page.locator('mark[data-sh-kind="semantic"]');
  await expect(marks).toHaveCount(2);

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  // The popup asks the active tab, which has to be the page.
  await page.bringToFront();
  await popup.locator("#refine").dispatchEvent("click");

  await expect(marks).toHaveText(["The new automobile is really very fast today."]);
  await expect(popup.locator("#refine-state")).toHaveText("Refined.");
});

test("colors stronger hits more intensely", async ({ context, worker }) => {
  await setProfiles(worker, [semantic(["car"])]);
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4173/shades.html");

  const strong = page.locator("#strong mark");
  const weak = page.locator("#weak mark");
  await expect(strong).toHaveAttribute("data-sh-level", "3");
  await expect(weak).toHaveAttribute("data-sh-level", "0");
  const color = (mark: typeof strong) =>
    mark.evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(await color(strong)).not.toBe(await color(weak));
});
