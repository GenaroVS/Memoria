import { test, expect } from "@playwright/test";
test.use({ viewport: { width: 1440, height: 920 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/?compare");
  await expect(page.getByRole("heading", { name: "Disclosure comparison" })).toBeVisible();
});
test("compares all methods on each distribution and links scroll by date", async ({ page }) => {
  await expect(page.locator(".dataset")).toHaveCount(14);
  await expect(page.getByRole("article")).toHaveCount(28);
  const row = page.locator(".dataset").first();
  const progressive = row.locator(".flow").first();
  const initial = await row.locator(".focus").first().innerText();
  await progressive.evaluate((node) => node.scrollBy(0, 137));
  await expect(row.locator(".focus").first()).not.toHaveText(initial);
  await expect
    .poll(async () => new Set(await row.locator(".focus").allTextContents()).size)
    .toBe(1);
  await row.getByLabel("Zoom in Progressive").click();
  await expect(row.locator(".metrics strong")).toHaveText([/20 \/ 100/, /20 \/ 100/]);
  const dates = await row.locator(".focus").allTextContents();
  const control = page.getByLabel("Priority gap");
  await expect(control).toHaveValue("0.05");
  await control.selectOption("0");
  await expect(row.locator(".focus")).toHaveText(dates);
  await expect(row.locator(".metrics strong")).toHaveText([/20 \/ 100/, /20 \/ 100/]);
  await page.getByLabel("Link scroll").uncheck();
  await row.getByLabel("Zoom in Prominence").click();
  await expect(row.locator(".metrics strong")).toHaveText([/20 \/ 100/, /40 \/ 100/]);
  await row.getByText("Reset row").click();
  await expect(row.locator(".focus").first()).toHaveText(initial);
  const bar = (await row.locator(".bars").boundingBox())!;
  await page.mouse.move(bar.x + bar.width * 0.4, bar.y + 10);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width * 0.5, bar.y + 10);
  await page.mouse.up();
  const counter = row.locator(".metrics strong").first();
  await expect(counter).not.toHaveText(/≤ (0|10|20|40|80|100) \//);
  const cutoff = await counter.innerText();
  await progressive.evaluate((node) => node.scrollBy(0, 120));
  await expect(counter).toHaveText(cutoff);
});
test("inspects group pages, changes datasets and fits a phone", async ({ page }) => {
  await page.getByRole("combobox", { name: "Distribution" }).selectOption("simultaneous");
  await expect(page.locator(".group")).toHaveCount(2);
  await page.locator(".group").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Event 0 ·", { exact: false })).toBeVisible();
  await expect(dialog.locator(".first-levels").first().locator("span")).toHaveCount(2);
  await dialog.getByText("Next").click();
  await expect(dialog.getByText("Event 0 ·", { exact: false })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("combobox", { name: "Distribution" }).selectOption("malformed");
  await page.getByRole("combobox", { name: "Events" }).selectOption("500");
  await expect(page.getByText("450 events · 50 excluded")).toBeVisible();
  await page.setViewportSize({ width: 360, height: 780 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
});
