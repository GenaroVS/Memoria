import { expect, test } from "@playwright/test";

test("a marker opens details directly and becomes a single card when space returns", async ({
  browser,
}) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 260, height: 850 } });
  await page.goto("/e2e/fixture.html?custom");
  await page.evaluate(() => window.mount("landing"));
  const frame = page.locator("[data-budget]");
  const event = frame.getByRole("button", { name: /Lunar landing/ });
  await expect(event).toHaveAccessibleName(/Lunar landing.*1969-07-20T16:17:40.12-04:00/);
  await expect(frame.locator("[data-detail]")).toHaveCount(0);
  await page.evaluate(() => {
    document.body.dataset.selections = "0";
    window.ref.current.subscribe((state) => {
      if (state.selectedId === "landing")
        document.body.dataset.selections = String(Number(document.body.dataset.selections) + 1);
    });
  });
  let count = 0;
  for (const activate of [
    () => event.press("Enter"),
    () => event.press("Space"),
    () => event.click(),
    () => event.tap(),
  ]) {
    await event.focus();
    await event.hover();
    await expect(page.locator("article, [role=dialog]")).toHaveCount(0);
    await activate();
    await expect(page.locator("article h3")).toHaveText("Lunar landing");
    await expect(page.locator("body")).toHaveAttribute("data-selections", String(++count));
    await page.getByRole("button", { name: "Close details" }).click();
  }
  await page.setViewportSize({ width: 490, height: 850 });
  await expect(frame.locator("[data-detail]")).toHaveCount(1);
  await expect(event).toHaveCount(1);
  await page.close();
});

test("restoring a saved in-memory viewport updates its announcement and brush", async ({
  page,
}) => {
  await page.setViewportSize({ width: 350, height: 850 });
  await page.goto("/e2e/fixture.html");
  const cluster = page.locator('[data-badge="cluster"]').first();
  await cluster.click();
  const back = page.getByRole("button", { name: /Previous range/ });
  await expect(back).toBeVisible();
  const saved = await page.evaluate(() => window.ref.current.getState().range);
  const brush = page.getByLabel("Brush end");
  const end = await brush.inputValue();
  await back.click();
  await expect(brush).toHaveValue("1000");
  await page.evaluate((range) => window.ref.current.dispatch({ type: "brush", range }), saved);
  await expect(brush).toHaveValue(end);
  await expect(page.getByRole("status")).toContainText(saved.end);
  await expect(back).toHaveCount(0);
});

test("late remote zoom results cannot replace a restored viewport", async ({ page }) => {
  await page.goto("/e2e/fixture.html?badges&nested&delayZoom");
  const cluster = page.locator('[data-badge="cluster"]');
  await cluster.click();
  await expect(page.locator("body")).toHaveAttribute("data-pending", "true");
  await page.getByRole("button", { name: /Previous range/ }).click();
  await page.evaluate(() => window.release());
  await expect(page.locator("body")).toHaveAttribute("data-pending", "false");
  await expect(cluster).toHaveAccessibleName(/1920–1929/);
  await expect(page.getByRole("status")).toContainText("1900");
  await expect(page.getByLabel("Brush end")).toHaveValue("1000");
});

test("a delayed retry cannot append stale group members after filtering", async ({ page }) => {
  await page.goto("/e2e/fixture.html?pages&group&fail=2&delayRetry");
  const group = page.locator('[data-badge="group"]');
  await group.focus();
  const panel = page.getByRole("dialog");
  await panel.getByText("Load more").click();
  await panel.getByText("Retry").click();
  await expect(page.locator("body")).toHaveAttribute(
    "data-retry-start",
    "1900-01-01T00:00:00.000Z",
  );
  await page.getByRole("searchbox").fill("Record 1");
  await expect(group).toHaveAccessibleName(/11 simultaneous events/);
  await group.focus();
  await expect(panel.getByRole("button", { name: /Record/ })).toHaveCount(10);
  await page.evaluate(() => window.release());
  await expect(page.locator("body")).toHaveAttribute("data-retry-done", "true");
  await panel.getByText("Load more").click();
  await expect(panel.getByRole("button", { name: /Record/ })).toHaveCount(11);
  await expect(panel.getByText("Record 2", { exact: true })).toHaveCount(0);
});
