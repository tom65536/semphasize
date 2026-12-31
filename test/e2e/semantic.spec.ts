import { expect, profile, setProfiles, stats, test } from "./extension";

const PAGE = "http://127.0.0.1:4173/semantic.html";
const semantic = (terms: string[]) => profile("s", "#1971c2", terms, { mode: "semantic" });

test("marks sentences with synonyms by a background color only", async ({ context, worker }) => {
  await setProfiles(worker, [semantic(["car"])]);
  const page = await context.newPage();
  await page.goto(PAGE);

  const mark = page.locator('mark[data-sh-kind="semantic"]');
  await expect(mark).toHaveText(["The new automobile is really very fast today."]);
  await expect(mark).toHaveCSS("text-decoration-line", "none");
  await expect(mark).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(mark).toHaveCSS("font-weight", "400");
  expect((await stats(worker)).counts.s).toBe(1);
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

test("shows the model state and mode options in the popup", async ({
  context,
  worker,
  extensionId,
}) => {
  await setProfiles(worker, [semantic(["car"])]);
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);

  await expect(popup.locator("#model")).toHaveAttribute("data-status", "ready");
  await expect(popup.locator("select.threshold")).toHaveValue("0.55");
  await popup.locator("select.mode").selectOption("literal");
  await expect(popup.locator("#model")).toBeHidden();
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
