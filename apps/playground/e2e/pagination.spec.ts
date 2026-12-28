import { test, expect, type Page } from "@playwright/test";
async function openPages(page: Page, group: boolean, options = "") {
  await page.goto("/e2e/fixture.html?pages" + (group ? "&group" : "") + options);
  if (group) await page.getByRole("button", { name: "20 simultaneous events" }).click();
  else await page.locator("summary").click();
  return page.locator(group ? "[role=dialog]" : "details");
}
for (const group of [false, true]) {
  const name = group ? "group" : "list";
  test(name + " preserves equivalent traversals", async ({ page }) => {
    const view = await openPages(page, group);
    await view.getByText("Load more").click();
    const rows = view.getByRole("button", { name: /Record/ });
    const expected = Array.from({ length: group ? 20 : 44 }, (_, i) => "Record " + i);
    if (group) expected.sort(); // Exact ties use stable string IDs.
    await expect(rows.locator("span")).toHaveText(expected.slice(0, 40));
    await page.evaluate(() => {
      const c = window.ref.current;
      c.dispatch({ type: "filter", filters: { ...c.getState().filters, tags: [] } });
      c.dispatch({ type: "brush", range: { ...c.getState().range } });
    });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(page.locator("body")).toHaveAttribute("data-calls", "2");
    await expect(rows.locator("span")).toHaveText(expected.slice(0, 40));
    if (!group) await view.getByText("Load more").click();
    await expect(rows.locator("span")).toHaveText(expected);
    await expect(view.getByText("Load more")).toHaveCount(0);
  });
  for (const failure of ["&fail=1", "&fail=2", "&fail=2&reject"])
    test(name + " retries " + failure, async ({ page }) => {
      const view = await openPages(page, group, failure);
      const first = failure === "&fail=1";
      if (!first) await view.getByText("Load more").click();
      const rows = view.getByRole("button", { name: /Record/ });
      await expect(view.getByRole("alert")).toBeVisible();
      await expect(rows).toHaveCount(first ? 0 : group ? 10 : 20);
      await view.getByText("Retry").click();
      await expect(rows).toHaveCount((first ? 1 : 2) * (group ? 10 : 20));
      await expect(view.getByRole("alert")).toHaveCount(0);
      await expect(page.locator("body")).toHaveAttribute("data-calls", first ? "2" : "3");
    });
}
