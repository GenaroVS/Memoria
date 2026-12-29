import { expect, test } from "@playwright/test";

for (const width of [350, 1100]) {
  test(
    "equal counts expose distinct group and cluster previews at " + width,
    async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: true });
      await page.goto("/e2e/fixture.html?badges");
      const group = page.getByRole("button", { name: /2 simultaneous events at 1912/ });
      const cluster = page.getByRole("button", { name: /2 events in 1920–1929/ });
      await expect(group.locator("[data-count]")).toHaveText("2");
      await expect(cluster.locator("[data-count]")).toHaveText("2");
      expect(await group.locator("path").getAttribute("d")).not.toEqual(
        await cluster.locator("path").getAttribute("d"),
      );
      const state = () => page.evaluate(() => window.ref.current.getState());
      const before = await state();
      const preview = page.getByRole("dialog");
      for (const inspect of [() => cluster.hover(), () => cluster.focus(), () => cluster.tap()]) {
        await inspect();
        await expect(preview).toContainText("10 years");
        await expect(preview).toContainText("Coverage is uncertain");
        await expect(preview).toContainText("Until 1930-01-01 UTC (exclusive)");
        await page.keyboard.press("Escape");
        await expect(preview).toHaveCount(0);
        await expect(cluster).toBeFocused();
        await cluster.blur();
      }
      expect(await state()).toEqual(before);
      expect(await page.locator("body").getAttribute("data-calls")).toBeNull();
      await group.press("Enter");
      await expect(preview.getByRole("button")).toHaveCount(2);
      await expect(page.locator("body")).toHaveAttribute("data-calls", "1");
      await page.close();
    },
  );
}

test("a sparse badge gains wording and a date as the axis grows", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto("/e2e/fixture.html?badges&sparse");
  const group = page.locator('[data-badge="group"]');
  await expect(group.locator("[data-caption]")).toHaveAttribute("data-caption", "minimal");
  await page.setViewportSize({ width: 1300, height: 800 });
  await expect(group.locator("[data-caption]")).toHaveAttribute("data-caption", "compact");
  await page.setViewportSize({ width: 1900, height: 800 });
  await expect(group).toContainText("simultaneous events");
  await expect(group).toContainText("1 Jan 1960");
  await expect(page.locator('[data-badge="cluster"]')).toContainText("1920–1929");
  await page.setViewportSize({ width: 350, height: 800 });
  await expect(group.locator("[data-count]")).toHaveText("2");
});
