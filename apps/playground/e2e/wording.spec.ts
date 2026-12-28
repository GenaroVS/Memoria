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

test("chronological rows distinguish one visit from sustained work before selection", async ({
  page,
}) => {
  await page.goto("/e2e/fixture.html?wording");
  await page.locator("summary").click();
  const list = page.locator("details");
  for (const [date, summary] of [
    ["Occurred sometime between 1921 and 1925", "One visit"],
    ["From 1921 through 1925", "Ongoing work"],
  ] as const) {
    const row = list.getByRole("button", { name: "Harbor survey " + date, exact: true });
    await expect(row.getByText(date)).toBeVisible();
    await row.click();
    await expect(page.locator("article")).toContainText(summary);
  }
});

test("a shared UTC start keeps each member's own offset and end", async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 700 });
  await page.goto("/e2e/fixture.html");
  await page.evaluate(() => window.mount("surveys"));
  const shared = "1921-01-01T00:00:00.000Z";
  const badge = page.getByRole("button", { name: "2 simultaneous events at " + shared });
  await badge.focus();
  const group = page.getByRole("dialog");
  await expect(group.getByText(shared)).toBeVisible();
  await expect(
    group.getByRole("button", { name: /Harbor survey From 1921-01-01T00:00Z through 1922/ }),
  ).toBeVisible();
  const long = group.getByRole("button", {
    name: /Harbor survey From 1921-01-01T01:00\+01:00 through 1925/,
  });
  await long.press("Enter");
  await expect(page.locator("article")).toContainText("through 1925");
});

for (const custom of [false, true]) {
  test(
    (custom ? "custom" : "default") + " cards follow zoom without losing the source offset",
    async ({ page }) => {
      await page.goto("/e2e/fixture.html" + (custom ? "?custom" : ""));
      await page.evaluate(() => window.mount("landing"));
      const card = page.locator("button[data-detail]");
      await expect(card).toContainText("20 Jul 1969");
      await expect(card).not.toContainText("20:17");
      const source = "1969-07-20T16:17:40.12-04:00";
      await expect(card).toHaveAccessibleDescription(source);
      await page.evaluate(() =>
        window.ref.current.dispatch({
          type: "brush",
          range: { start: "1969-07-20", end: "1969-07-21" },
        }),
      );
      await expect(card).toContainText("20 Jul 1969 · 20:17:40 UTC");
      await card.click();
      await expect(page.locator("article")).toContainText(source);
      await page.evaluate(() => document.body.style.setProperty("--memoria-height", "52px"));
      await expect(card).toHaveAttribute("data-detail", "compact");
      await expect(card).toContainText("20:17 UTC");
    },
  );
}
