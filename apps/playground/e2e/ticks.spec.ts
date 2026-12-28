import { test, expect } from "@playwright/test";
test("daily ticks are readable without hover at the five-day threshold", async ({ page }) => {
  await page.goto("/e2e/fixture.html?ticks");
  await page.waitForFunction(() => window.ref?.current);
  for (const end of ["2000-01-05T23:59:59.999Z", "2000-01-06", "2000-01-06T00:00:00.001Z"]) {
    await page.evaluate(
      (end) => window.ref.current.dispatch({ type: "brush", range: { start: "2000", end } }),
      end,
    );
    const labels = page.locator("[data-budget] span[title]");
    await expect(labels).toHaveText([
      "2000-01-01",
      "2000-01-02",
      "2000-01-03",
      "2000-01-04",
      "2000-01-05",
    ]);
    for (const label of await labels.all()) await expect(label).toBeVisible();
  }
});
