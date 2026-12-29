import { expect, test } from "@playwright/test";

test("zoom twice and return twice with filters, overview and focus in sync", async ({ page }) => {
  await page.goto("/e2e/fixture.html?badges&nested");
  const search = page.getByRole("searchbox");
  await search.fill("Record");
  const cluster = page.locator('[data-badge="cluster"]');
  const back = page.getByRole("button", { name: /Previous range/ });
  const brush = page.getByLabel("Brush start");
  await cluster.press("Enter");
  await expect(back).toBeVisible();
  await expect(page.getByRole("group", { name: "Timeline navigation" })).toBeFocused();
  await expect(page.getByRole("status")).toContainText("1920");
  const first = await brush.inputValue();
  expect(+first).toBeGreaterThan(0);
  await cluster.click();
  await expect(page.getByRole("status")).toContainText("1922");
  expect(+(await brush.inputValue())).toBeGreaterThan(+first);
  await cluster.focus();
  await expect(page.getByRole("dialog")).toContainText("cannot be narrowed");
  await page.getByRole("button", { name: "Browse chronological list" }).click();
  await expect(page.locator("details")).toHaveAttribute("open", "");
  await back.press("Space");
  await expect(brush).toHaveValue(first);
  await back.click();
  await expect(brush).toHaveValue("0");
  await expect(back).toHaveCount(0);
  await expect(search).toHaveValue("Record");
});

test("touch inspects before explicit zoom and replacing the dataset clears history", async ({
  browser,
}) => {
  const page = await browser.newPage({ hasTouch: true, viewport: { width: 350, height: 780 } });
  await page.goto("/e2e/fixture.html?badges");
  await page.locator('[data-badge="cluster"]').tap();
  await page.getByRole("button", { name: "Zoom into interval", exact: true }).tap();
  const back = page.getByRole("button", { name: /Previous range/ });
  await expect(back).toBeVisible();
  await page.evaluate(() => window.mount("landing"));
  await expect(back).toHaveCount(0);
  await page.close();
});
