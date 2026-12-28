import { test, expect } from "@playwright/test";
test("identically titled events have distinct visible dates and accessible names", async ({
  page,
}) => {
  await page.goto("/e2e/fixture.html?wording");
  for (const [height, level, point, span] of [
    [640, "expanded", "Occurred sometime between 1921 and 1925", "From 1921 through 1925"],
    [52, "compact", "Between 1921 and 1925", "1921 – 1925"],
  ] as const) {
    await page.evaluate(
      (h) => document.body.style.setProperty("--memoria-height", h + "px"),
      height,
    );
    const cards = page.locator("button[data-detail=" + level + "]");
    await expect(cards).toHaveCount(2);
    for (const [i, text, full] of [
      [0, point, "Occurred sometime between 1921 and 1925"],
      [1, span, "From 1921 through 1925"],
    ] as const) {
      await expect(cards.nth(i)).toContainText(text);
      await expect(cards.nth(i)).toHaveAccessibleName(new RegExp("Harbor survey.*" + text));
      await cards.nth(i).click();
      await expect(page.locator("article")).toContainText(full);
    }
  }
});
