import { expect, test } from "@playwright/test";

for (const width of [350, 1100]) {
  test(
    "equal counts expose distinct group and cluster previews at " + width,
    async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: true });
      await page.goto("/e2e/fixture.html?badges");
      const group = page.getByRole("button", { name: /2 simultaneous events at 1912/ });
      const cluster = page.getByRole("button", { name: /2 events in 1920–1929/ });
      await expect(group).toHaveText("2");
      await expect(cluster).toHaveText("2");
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
