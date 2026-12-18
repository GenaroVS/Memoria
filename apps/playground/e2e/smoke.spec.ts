import { expect, test } from "@playwright/test";
test("mounts the playground", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Memoria playground" })).toBeVisible();
});
