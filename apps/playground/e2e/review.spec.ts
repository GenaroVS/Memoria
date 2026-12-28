import { test, expect } from "@playwright/test";
import type { TimelineController } from "@memoria/core";
declare global {
  interface Window {
    mount: (source: string) => void;
    release: () => void;
    ref: { current: TimelineController };
  }
}
test.beforeEach(async ({ page }) => {
  await page.goto("/e2e/fixture.html");
  await page.waitForFunction(() => window.ref?.current);
});
test("provider replacement clears pages even on failure or late completion", async ({ page }) => {
  await page.evaluate(() => window.mount("old"));
  const list = page.locator("details");
  await list.locator("summary").click();
  await list.getByText("Load more").click();
  await expect(list.getByText("Record 39")).toBeVisible();
  await list.getByText("Load more").click();
  await expect(list.locator("[aria-busy=true]")).toBeVisible();
  await page.evaluate(() => window.mount("failed"));
  await expect(list.getByRole("alert")).toHaveText("Forbidden");
  await expect(list.getByRole("button")).toHaveCount(0);
  await page.evaluate(() => {
    window.release();
    window.mount("restricted");
  });
  await expect(list.getByRole("button").locator("span")).toHaveText(["Record 0"]);
  await expect(list.getByRole("alert")).toHaveCount(0);
});
test("static ref validates selections synchronously", async ({ page }) => {
  expect(
    await page.evaluate(() => {
      const c = window.ref.current;
      c.dispatch({ type: "filter", filters: { search: "Record 0" } });
      const before = c.getState();
      const select = (id: string) => c.dispatch({ type: "select", id });
      return [select("missing"), select("1"), before === c.getState(), select("0")];
    }),
  ).toMatchObject([
    { ok: false, code: "unknown-event" },
    { ok: false, code: "filtered-out" },
    true,
    { ok: true, state: { selectedId: "0", data: { status: "ready" } } },
  ]);
});
test("two columns share one reachable badge strip", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 656, height: 1050 }, hasTouch: true });
  await page.goto("/e2e/fixture.html");
  const groups = page.getByRole("button", { name: "2 simultaneous events" });
  await expect(groups.first()).toBeVisible();
  const boxes = await groups.evaluateAll((nodes) =>
    nodes.map((n) => n.getBoundingClientRect().top),
  );
  expect(boxes.length).toBeGreaterThan(1);
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i]! - boxes[i - 1]!).toBeGreaterThanOrEqual(40);
  for (const group of await groups.all()) {
    const id = await group.getAttribute("data-start");
    const n = (Number(id!.slice(0, 4)) - 1900) / 2;
    for (const open of [() => group.hover(), () => group.tap(), () => group.press("Enter")]) {
      await open();
      await expect(page.getByRole("dialog").getByRole("button").locator("span")).toHaveText([
        "Record " + n,
        "Record " + (n + 1),
      ]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  }
  await page.close();
});
test("both clipped endpoint bands render separately", async ({ page }) => {
  await page.evaluate(() => window.mount("dates"));
  const dotted = page.locator("line[stroke-dasharray]");
  await expect(dotted).toHaveCount(2);
  const lines = await dotted.evaluateAll((lines) =>
    lines.map((l) => [Number(l.getAttribute("y1")), Number(l.getAttribute("y2"))]),
  );
  expect(lines[0]![0]).toBe(0);
  expect(lines[0]![1]).toBeCloseTo(19.2, 0);
  expect(lines[1]![0]).toBeCloseTo(576, 0);
  expect(lines[1]![1]).toBe(640);
  await expect(page.locator('line[y1="0"][y2="5"]')).toHaveCount(2);
  await expect(page.locator('line[y1="640"][y2="635"]')).toHaveCount(2);
});
test("cards keep date precision across detail levels", async ({ page }) => {
  await page.evaluate(() => window.mount("precision"));
  for (const [height, detail] of [
    [640, "expanded"],
    [52, "compact"],
  ] as const) {
    await page.evaluate(
      (h) => document.body.style.setProperty("--memoria-height", h + "px"),
      height,
    );
    const cards = page.locator("button[data-detail=" + detail + "]");
    await expect(cards).toHaveCount(2);
    await expect(cards.first()).toContainText("1900 (century)");
    await expect(cards.last()).toContainText(
      detail === "compact" ? "2001 – Approx. 2010" : "From 2001 through Approx. 2010",
    );
  }
});
