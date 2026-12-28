import { test, expect } from "@playwright/test";
for (const width of [366, 1616])
  test("break and groups remain distinct at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 950 });
    await page.goto("/e2e/gap.html");
    const frame = page.locator("[data-budget]");
    const caption = frame.locator("span").filter({ hasText: "92 years compressed" });
    await expect(caption).toBeVisible();
    await expect(caption).toContainText("1907–1999");
    const marker = frame.locator("span").filter({ hasText: "//" });
    await expect(marker).toBeVisible();
    const groups = page.getByRole("button", { name: "2 simultaneous events" });
    await expect(groups).toHaveCount(2);
    for (const label of [caption, marker]) {
      const b = (await label.boundingBox())!;
      for (const other of await frame.locator("button,span[title]").all()) {
        if ((await other.textContent())?.includes("compressed")) continue;
        const r = (await other.boundingBox())!;
        expect(
          b.x + b.width <= r.x ||
            r.x + r.width <= b.x ||
            b.y + b.height <= r.y ||
            r.y + r.height <= b.y,
        ).toBe(true);
      }
    }
    for (const group of await groups.all()) {
      await group.click();
      await expect(page.getByRole("dialog").getByRole("button")).toHaveCount(2);
      await page.keyboard.press("Escape");
    }
    await page.evaluate(() => document.body.style.setProperty("--memoria-height", "100px"));
    await expect(marker).toHaveCount(0);
    await expect(caption).toHaveCount(0);
  });
