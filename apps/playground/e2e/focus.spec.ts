import { expect, test } from "@playwright/test";
test.use({ viewport: { width: 656, height: 1050 }, hasTouch: true });
test.beforeEach(async ({ page }) => {
  await page.clock.install();
});
test("focused anchor and panel take priority over hover in either direction", async ({ page }) => {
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
    await page.clock.fastForward(400);
    await expect(a).toHaveAttribute("aria-expanded", "true");
    await expect(panel).toHaveCount(1);
    await panel.getByRole("button").first().focus();
    await page.mouse.move(1, 1);
    await b.hover();
    await page.clock.fastForward(400);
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

test("hover keeps a blurred panel open until the pointer leaves", async ({ page }) => {
  await page.goto("/e2e/fixture.html");
  const panel = page.getByRole("dialog");
  await page.locator("[data-start]").first().focus();
  await panel.getByRole("button").first().focus();
  await panel.hover();
  await page.getByRole("searchbox").focus();
  await page.clock.fastForward(400);
  await expect(panel).toBeVisible();
  await page.mouse.move(1, 1);
  await page.clock.fastForward(400);
  await expect(panel).toHaveCount(0);
});

test("Escape prioritizes keyboard focus across timelines, then the hover preview", async ({
  page,
}) => {
  await page.setViewportSize({ width: 656, height: 1900 });
  await page.goto("/e2e/fixture.html?pair");
  const timelines = page.locator("section");
  const a = timelines.first().locator("[data-start]").first();
  const b = timelines.last().locator("[data-start]").first();
  await a.focus();
  await timelines.first().getByRole("dialog").getByRole("button").first().focus();
  await b.hover();
  await expect(page.getByRole("dialog")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(a).toBeFocused();
  await expect(a).toHaveAttribute("aria-expanded", "false");
  await expect(b).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(b).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("touch and keyboard switches preserve selection, brush and scroll", async ({ page }) => {
  await page.goto("/e2e/fixture.html");
  const groups = page.locator("[data-start]");
  await expect(groups.first()).toBeVisible();
  await page.evaluate(() => {
    const controller = window.ref.current;
    controller.dispatch({ type: "brush", range: { start: "1900", end: "1930" } });
    controller.dispatch({ type: "select", id: "0" });
    document.body.style.minHeight = "2000px";
    window.scrollTo(0, 50);
  });
  await expect(page.locator("article h3")).toHaveText("Record 0");
  await expect(groups.nth(1)).toBeVisible();
  const snapshot = () => page.evaluate(() => ({ y: scrollY, ...window.ref.current.getState() }));
  const before = await snapshot();
  expect(before.y).toBe(50);
  expect(before.selectedId).toBe("0");
  expect(before.range.end).toContain("1930");
  await groups.first().focus();
  await groups.last().tap();
  await expect(groups.last()).toHaveAttribute("aria-expanded", "true");
  await groups.first().press("Enter");
  const panel = page.getByRole("dialog");
  await expect(panel).toHaveCount(1);
  await expect(groups.first()).toHaveAttribute("aria-expanded", "true");
  await expect(groups.last()).toHaveAttribute("aria-expanded", "false");
  await expect(panel.locator("button:focus, :scope:focus")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(groups.first()).toBeFocused();
  expect(await snapshot()).toEqual(before);
});

test("filtering out the active group releases ownership", async ({ page }) => {
  await page.goto("/e2e/fixture.html");
  const groups = page.locator("[data-start]");
  await groups.first().focus();
  await expect(page.getByRole("dialog")).toBeVisible();
  const filter = (search: string) =>
    page.evaluate((search) => {
      window.ref.current.dispatch({ type: "filter", filters: { search } });
    }, search);
  await filter("Record 0");
  await expect(groups).toHaveCount(0);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await filter("");
  await groups.last().hover();
  await page.clock.fastForward(400);
  await expect(groups.last()).toHaveAttribute("aria-expanded", "true");
});
