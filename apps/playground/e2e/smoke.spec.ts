import { tickCandidates } from "@memoria/core";
import { expect, test } from "@playwright/test";
test("mounts the playground", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Memoria playground" })).toBeVisible();
});
for (const width of [350, 1100]) {
  test("shared anchor at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    await page.goto("/");
    const anchor = page.getByRole("button", { name: "30 simultaneous events" });
    await anchor.hover();
    const group = page.getByRole("dialog");
    await group.hover();
    await expect(group.getByRole("button", { name: /Observation/ })).toHaveCount(10);
    await page.keyboard.press("Escape");
    await expect(group).toHaveCount(0);
    await expect(anchor).toBeFocused();
    await anchor.press("Enter");
    await group.getByText("Load more").click();
    await group.getByText("Load more").click();
    await expect(group.getByRole("button", { name: /Observation/ })).toHaveCount(30);
    await expect(group.getByRole("button").locator("span")).toHaveText(
      Array.from({ length: 30 }, (_, i) => "Observation " + (i + 1)),
    );
    await group.getByText("Observation 30", { exact: true }).click();
    await expect(page.getByRole("heading", { name: "Observation 30" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}
test("touch opens members directly", async ({ browser }) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 350, height: 700 } });
  await page.goto("/");
  await page.getByRole("button", { name: "30 simultaneous events" }).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.close();
});
test("hidden sidebar, brush, custom cards and resize", async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 900 });
  await page.goto("/?hidden");
  await expect(page.locator("[data-budget]")).toHaveCount(0);
  await page.getByText("Show timeline").click();
  const frame = page.locator("[data-budget]");
  await expect(frame).toHaveAttribute("data-budget", "11");
  await page.getByLabel("Brush start").press("ArrowRight");
  const value = await page.getByLabel("Brush start").inputValue();
  expect(+value).toBeGreaterThan(0);
  await page.getByText("Custom cards").click();
  await expect(page.locator("button[data-detail]").first()).toBeVisible();
  await page.setViewportSize({ width: 1080, height: 900 });
  await expect(frame).toHaveAttribute("data-orientation", "horizontal");
  await expect(page.getByLabel("Brush start")).toHaveValue(value);
  await page.getByLabel("Orientation", { exact: true }).selectOption("vertical");
  await expect(frame).toHaveAttribute("data-orientation", "vertical");
});
test("obsolete responses cannot replace current matches", async ({ page }) => {
  await page.goto("/?remote");
  const search = page.getByRole("searchbox");
  await search.fill("survey");
  await page.waitForTimeout(60);
  await search.fill("nesting");
  await expect(page.locator("button[data-detail]")).toContainText("nesting");
  await page.waitForTimeout(500);
  await expect(page.locator("button[data-detail]")).toContainText("nesting");
});
test("dragging the overview commits the same brush across a reflow", async ({ page }) => {
  await page.goto("/");
  const overview = page.locator('[aria-label="Overview"] svg');
  const box = (await overview.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.2, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + 10);
  await page.mouse.up();
  const start = page.getByLabel("Brush start");
  await expect.poll(async () => Math.round(Number(await start.inputValue()) / 10)).toBe(20);
  await page.setViewportSize({ width: 350, height: 850 });
  await expect(page.locator("[data-budget]")).toHaveAttribute("data-budget", "11");
  expect(Math.round(Number(await start.inputValue()) / 10)).toBe(20);
});

test("custom cards preserve uncertainty and approximation", async ({ page }) => {
  await page.goto("/");
  await page.getByText("Custom cards").click();
  for (const [term, date] of [
    ["nesting", "Between 1921 and 1925"],
    ["mapping", "Approx. 1978"],
  ] as const) {
    await page.getByRole("searchbox").fill(term);
    await expect(page.locator("button[data-detail]")).toContainText(date);
  }
});
test("the renderer paints core tick dates and labels", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox").fill("no matching observation");
  const { ticks } = tickCandidates({ start: "1900", end: "2000" });
  const labels = page.locator("[data-budget] span[title]");
  await expect(labels).toHaveText(ticks.map((t) => t.text));
  expect(await labels.evaluateAll((nodes) => nodes.map((n) => n.getAttribute("title")))).toEqual(
    ticks.map((t) => t.date),
  );
});
