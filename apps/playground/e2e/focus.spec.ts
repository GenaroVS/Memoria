import { expect, test } from "@playwright/test";
test("focused anchor and panel take priority over hover in either direction", async ({ page }) => {
  await page.setViewportSize({ width: 656, height: 1050 });
  await page.goto("/e2e/fixture.html");
  const buttons = page.locator("[data-start]");
  const first = buttons.first(),
    last = buttons.last(),
    panel = page.getByRole("dialog");
  await expect(first).toBeVisible();
  const state = () => page.evaluate(() => [scrollY, window.ref.current.getState()]);
  const before = await state();
  for (const [a, b] of [
    [first, last],
    [last, first],
  ] as const) {
    await a.focus();
    await expect(panel).toHaveCount(1);
    await b.hover();
    await expect(a).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toHaveCount(1);
    await panel.getByRole("button").first().focus();
    await page.mouse.move(1, 1);
    await b.hover();
    await expect(panel).toHaveCount(1);
    await expect(a).toHaveAttribute("aria-expanded", "true");
    await b.click();
    await expect(b).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toHaveCount(1);
    await page.keyboard.press("Escape");
    await expect(b).toBeFocused();
    await expect(panel).toHaveCount(0);
    await page.getByRole("searchbox").click();
  }
  await first.hover();
  await panel.hover();
  await expect(panel).toHaveCount(1);
  await page.getByRole("searchbox").click();
  await expect(panel).toHaveCount(0);
  expect(await state()).toEqual(before);
});
