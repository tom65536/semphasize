import { expect, FIXTURE, profile, setProfiles, stats, test } from "./extension";

test("highlights two profiles at once and removes them again", async ({ context, worker }) => {
  await setProfiles(worker, [
    profile("fruit", "#e8590c", ["apple", "apples"]),
    profile("color", "#1971c2", ["yellow"], { priority: 1 }),
  ]);
  const page = await context.newPage();
  await page.goto(FIXTURE);

  // "Apples" plus "apple" split over two text nodes; form fields stay untouched.
  await expect(page.locator('mark[data-sh-profile="fruit"]')).toHaveCount(3);
  const yellow = page.locator('mark[data-sh-profile="color"]');
  await expect(yellow).toHaveText("yellow");
  await expect(yellow).toHaveCSS("text-decoration-color", "rgb(25, 113, 194)");
  await expect(yellow).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await page.evaluate(() => document.body.insertAdjacentHTML("beforeend", "<p>more apple</p>"));
  await expect(page.locator('mark[data-sh-profile="fruit"]')).toHaveCount(4);

  await setProfiles(worker, []);
  await expect(page.locator("mark")).toHaveCount(0);
  // The page gets its own text node back, so scripts holding it keep working.
  expect(
    await page.evaluate(
      () =>
        document.querySelector("h1")!.firstChild ===
        (window as unknown as { originalHeading: Node }).originalHeading,
    ),
  ).toBe(true);
});

test("marks a 50 KB page within the budget", async ({ context, worker }) => {
  await setProfiles(worker, [profile("p", "#e8590c", ["lorem", "dolor", "amet"])]);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  await expect(page.locator("mark")).toHaveCount(0);

  await page.evaluate(() => {
    const text = "Lorem ipsum dolor sit amet, consectetur adipiscing elit. ".repeat(9);
    document.body.innerHTML = `<p>${text}</p>`.repeat(100);
  });
  await expect(page.locator("mark")).toHaveCount(2700);
  // Duration of the last scan as measured by the content script (without the debounce).
  await expect.poll(async () => (await stats(worker)).scanMs).toBeGreaterThan(0);
  const { scanMs } = await stats(worker);
  console.log(`50 KB literal highlight: ${Math.round(scanMs)} ms`);
  expect(scanMs).toBeLessThan(300);
});

test("highlights new text on a page that never stops changing", async ({ context, worker }) => {
  await setProfiles(worker, [profile("p", "#e8590c", ["needle", "bananas"])]);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  // Wait for the first full scan, so that only the rescan can find the new text.
  await expect(page.locator("mark")).toHaveText("Bananas");
  await page.evaluate(() => {
    const ticker = document.body.appendChild(document.createElement("p"));
    let tick = 0;
    setInterval(() => (ticker.textContent = `tick ${tick++}`), 100);
    document.body.insertAdjacentHTML("beforeend", "<p>needle</p>");
  });
  await expect(page.locator("mark", { hasText: "needle" })).toBeVisible();
});

test("updates hits elsewhere when text appears or disappears", async ({ context, worker }) => {
  await setProfiles(worker, [profile("p", "#e8590c", ["pears (nots) kiwi", "bananas (1p) kiwi"])]);
  const page = await context.newPage();
  await page.goto(FIXTURE);
  const mark = (term: string) => page.locator(`mark[data-sh-term="${term}"]`);
  await expect(mark("pears (nots) kiwi")).toHaveText("pears");
  await expect(mark("bananas (1p) kiwi")).toHaveCount(0);

  // The new paragraph creates a hit in an earlier one.
  await page.evaluate(() =>
    document.querySelector("#split")!.insertAdjacentHTML("afterend", '<p id="new">kiwi</p>'),
  );
  await expect(mark("bananas (1p) kiwi")).toHaveText(["Bananas", "kiwi"]);
  // Text in the same sentence removes a hit.
  await page.evaluate(() => document.querySelector("h1")!.append(" and kiwi"));
  await expect(mark("pears (nots) kiwi")).toHaveCount(0);

  await page.evaluate(() => {
    document.querySelector("#new")!.remove();
    document.querySelector("h1")!.lastChild!.remove();
  });
  await expect(mark("pears (nots) kiwi")).toHaveText("pears");
  await expect(mark("bananas (1p) kiwi")).toHaveCount(0);
});
