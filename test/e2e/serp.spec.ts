import { expect, setProfiles, test } from "./extension";

interface Storage {
  storage: { local: { get(key: string): Promise<Record<string, unknown>> } };
}

test("offers the last web search as a profile", async ({ context, worker, extensionId }) => {
  await setProfiles(worker, []);
  const page = await context.newPage();
  await page.route("https://www.google.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><p>Results about solar panels and prices.</p>",
    }),
  );
  await page.goto("https://www.google.com/search?q=the+solar+panels");

  await expect
    .poll(() =>
      worker.evaluate(async () => {
        const api = (globalThis as unknown as { chrome: Storage }).chrome;
        return (await api.storage.local.get("semphasizeLastQuery")).semphasizeLastQuery;
      }),
    )
    .toEqual({ query: "the solar panels", handled: false });

  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
  await popup.getByRole("button", { name: "Use “the solar panels” as a profile" }).click();

  await expect(popup.locator("textarea")).toHaveValue("solar\npanels");
  await expect(popup.locator("#suggestion")).toBeHidden();
  await expect(page.locator("mark")).toHaveCount(2);
});
