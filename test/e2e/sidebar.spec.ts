import { expect, profile, setProfiles, test } from "./extension";

const PAGE = "http://127.0.0.1:4173/sidebar.html";

test("lists the best sentences and scrolls to them", async ({ context, worker, extensionId }) => {
  await setProfiles(worker, [profile("l", "#e8590c", ["solar", "roof"])]);
  const page = await context.newPage();
  await page.goto(PAGE);
  await expect(page.locator("mark").first()).toBeVisible();

  const sidebar = await context.newPage();
  await sidebar.goto(`chrome-extension://${extensionId}/src/sidebar/index.html`);
  // The sidebar asks the active tab, which has to be the page.
  await page.bringToFront();
  await sidebar.reload();
  await page.bringToFront();

  const snippets = sidebar.locator(".snippet");
  await expect(snippets.first()).toHaveText("Solar panels on the roof pay off quickly.");
  // The same text in the navigation comes after the main content, equal ones once.
  await expect(snippets).toHaveText([
    "Solar panels on the roof pay off quickly.",
    "The roof of the old house needs repair.",
    "Solar offers",
  ]);
  await expect(sidebar.locator(".overall")).toHaveText("Relevance 100%");

  const target = page.locator("#far mark").first();
  await expect(target).not.toBeInViewport();
  await snippets.nth(1).dispatchEvent("click");
  await expect(target).toBeInViewport();
  await expect(target).toHaveAttribute("data-sh-flash", "");

  await page.evaluate(() => {
    const added = document.createElement("p");
    added.textContent = "A new solar roof was added later.";
    document.querySelector("main")!.prepend(added);
  });
  await expect(snippets.filter({ hasText: "added later" })).toHaveCount(1);
});
