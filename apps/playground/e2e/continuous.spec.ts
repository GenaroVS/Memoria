import { test, expect } from "@playwright/test";

test.use({ viewport: { width: 980, height: 960 } });
test.beforeEach(async ({ page }) => {
  await page.goto("/?continuous");
  await expect(page.getByRole("region", { name: "Continuous timeline" })).toBeVisible();
});

test("scrolls through the hiatus, opens members and preserves geometry on return", async ({
  page,
}) => {
  const region = page.locator(".scroll");
  const group = region.getByRole("button", { name: /1954.*3.*Simultaneous events/i });
  await expect(group).toBeInViewport();
  await expect(region.getByText(/64 years compressed/)).toBeInViewport();
  await expect(region.locator('[data-detail="compact"]').first()).toBeAttached();
  await expect(region.locator('[data-detail="expanded"]').first()).toBeAttached();
  const before = await group.boundingBox();
  const offset = await region.evaluate((el) => el.scrollTop);
  await group.click();
  await page.getByRole("button", { name: /Channel survey/ }).click();
  await expect(page.getByRole("dialog")).toContainText("six transects");
  await page.keyboard.press("Escape");
  await expect(group).toBeFocused();
  const preparedAt = () =>
    page.evaluate(() => performance.getEntriesByName("memoria.prepare")[0]?.startTime);
  const timestamp = await preparedAt();
  expect(timestamp).toBeGreaterThan(0);
  await region.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(region.getByText("Open archive")).toBeInViewport();
  await region.evaluate((el) => (el.scrollTop = 0));
  await expect(region.getByText("First soundings")).toBeInViewport();
  await region.evaluate((el, y) => (el.scrollTop = y), offset);
  await expect(group).toBeInViewport();
  expect(Math.abs((await group.boundingBox())!.y - before!.y)).toBeLessThanOrEqual(1);
  expect(await preparedAt()).toBe(timestamp);
});

test("brush fits years, then a wheel moves past both boundaries without a new fit", async ({
  page,
}) => {
  const region = page.locator(".scroll");
  const brush = (await page.locator(".brush").boundingBox())!;
  const x = (year: number) => brush.x + (brush.width * (year - 1836)) / 192;
  await page.mouse.move(x(1963.5), brush.y + 15);
  await page.mouse.down();
  await page.mouse.move(x(1976.5), brush.y + 15);
  await expect(page.locator(".brush .paired")).toHaveText("1963–1977");
  await page.mouse.up();
  await expect(page.getByLabel("From")).toHaveValue("1963");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("1977");
  await expect(region.getByText("Aerial survey")).toBeInViewport();
  await expect(region.getByText("Eelgrass beds")).toBeInViewport();
  const buffered = region.getByText("New breakwater");
  await expect(buffered).toBeAttached();
  await expect(buffered).not.toBeInViewport();
  const current = await region.evaluate((el) => el.scrollTop);
  await region.hover();
  await page.mouse.wheel(0, 450);
  await expect(buffered).toBeInViewport();
  await page.mouse.wheel(0, -900);
  await expect(region.getByText("Radio link")).toBeInViewport();
  expect(await region.evaluate((el) => el.scrollTop)).toBeLessThan(current);
  await region.getByText("Radio link").click();
  await expect(page.getByRole("dialog")).toContainText("shortwave");
});

test("narrow layout has accessible fit controls and collision-free cards", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 900 });
  await page.getByLabel("From").fill("1836");
  await page.getByLabel("To", { exact: true }).fill("2028");
  await page.getByRole("button", { name: "Fit years" }).click();
  await expect(page.locator("output")).toHaveText("1836 – 2028");
  const boxes = await page
    .locator(".entry")
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().toJSON()));
  for (let i = 1; i < boxes.length; i++)
    expect(boxes[i].top).toBeGreaterThanOrEqual(boxes[i - 1].bottom);
  await page.locator(".entry").first().click();
  await expect(page.getByRole("dialog")).toContainText("First soundings");
});

test("a brush inside the hiatus shows context and resumes at either end", async ({ page }) => {
  await page.getByLabel("From").fill("1910");
  await page.getByLabel("To", { exact: true }).fill("1920");
  await page.getByRole("button", { name: "Fit years" }).click();
  await expect(page.getByText(/64 years compressed/)).toBeInViewport();
  await expect(page.getByText("Station reopens")).toBeInViewport();
  await expect(page.getByText("Last winter watch")).toBeInViewport();
  const region = page.locator(".scroll");
  await region.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(region.getByText("Open archive")).toBeInViewport();
  await expect(region.getByText("First soundings")).toHaveCount(0);
  await region.evaluate((el) => (el.scrollTop = 0));
  await expect(region.getByText("First soundings")).toBeInViewport();
  await expect(region.getByText("Open archive")).toHaveCount(0);
});

test("zoom, resize and a shared link preserve the focused reading", async ({ page }) => {
  const region = page.locator(".scroll");
  await page.getByLabel("From").fill("1958");
  await page.getByLabel("To", { exact: true }).fill("1982");
  await page.getByRole("button", { name: "Fit years" }).click();
  const buoy = region.getByRole("button", { name: /Buoy network/ });
  const distance = () =>
    buoy.evaluate((el) => {
      const box = el.getBoundingClientRect(),
        frame = el.closest(".scroll")!.getBoundingClientRect();
      return Math.abs(box.y + box.height / 2 - frame.y - frame.height / 2);
    });
  await expect.poll(distance).toBeLessThan(2);
  const size = await region.evaluate((el) => el.scrollHeight);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect.poll(() => region.evaluate((el) => el.scrollHeight)).toBeGreaterThan(size);
  await expect.poll(distance).toBeLessThan(2);
  await page.setViewportSize({ width: 720, height: 840 });
  await expect.poll(distance).toBeLessThan(2);
  const y = await region.evaluate((el) => el.scrollTop);
  const old = page.url();
  await region.evaluate((el) => el.scrollBy(0, 110));
  await expect.poll(() => page.url()).not.toBe(old);
  await expect(page).toHaveURL(/#v3-\d+-\d+\.\d+\.1$/);
  const link = page.url();
  await page.goto("about:blank");
  await page.goto(link);
  await expect
    .poll(async () => Math.abs((await region.evaluate((el) => el.scrollTop)) - (y + 110)))
    .toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Full history" }).click();
  await expect(page.locator("output")).toHaveText("1836 – 2028");
  await expect(page.getByRole("button", { name: "Zoom out" })).toBeDisabled();
});

test("reverse brushing shows both dates live and cancels without committing", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const bar = page.locator(".brush");
  const box = (await bar.boundingBox())!;
  const labels = bar.locator("span");
  await page.mouse.move(box.x + box.width - 1, box.y + 18);
  await page.mouse.down();
  await page.mouse.move(box.x + 1, box.y + 18);
  await expect(labels).toHaveText(["1836", "2028"]);
  const left = (await labels.first().boundingBox())!,
    right = (await labels.last().boundingBox())!;
  expect(left.x).toBeGreaterThanOrEqual(box.x);
  expect(right.x + right.width).toBeLessThanOrEqual(box.x + box.width);
  await bar.dispatchEvent("pointercancel");
  await page.mouse.up();
  await expect(labels).toHaveCount(0);
  await expect(page.getByLabel("From")).toHaveValue("1876");
});

test("deep zoom keeps neighboring cards close and stops at full detail", async ({ page }) => {
  const zoom = page.getByRole("button", { name: "Zoom in" });
  for (let i = 0; i < 10 && (await zoom.isEnabled()); i++) await zoom.click();
  await expect(zoom).toBeDisabled();
  const centers = await page.locator(".entry").evaluateAll((nodes) =>
    nodes.map((node) => {
      const b = node.getBoundingClientRect();
      return b.y + b.height / 2;
    }),
  );
  expect(centers.length).toBeGreaterThan(4);
  for (let i = 1; i < centers.length; i++) expect(centers[i]! - centers[i - 1]!).toBeCloseTo(168);
  await page.getByRole("button", { name: "Zoom out" }).click();
  await expect(zoom).toBeEnabled();
});

test("keyboard zoom splits a run, keeps the group and restores membership", async ({ page }) => {
  const region = page.locator(".scroll");
  const surface = region.locator(".surface");
  const run = region.getByRole("button", { name: /1876.*Events through 1882/ });
  await expect(run).toBeInViewport();
  const level = await surface.getAttribute("data-threshold");
  await region.focus();
  await page.keyboard.press("=");
  await expect(run).toHaveCount(0);
  await expect(region.getByText("Fog bell tested")).toBeAttached();
  await expect(region.getByText("Simultaneous events")).toBeAttached();
  await page.keyboard.press("-");
  await expect(surface).toHaveAttribute("data-threshold", level!);
  await expect(run).toBeInViewport();
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(surface).toHaveAttribute("data-threshold", level!);
  await run.click();
  await expect(page.getByRole("dialog").locator(".member")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await region.getByRole("button", { name: /1950.*View one entry/ }).click();
  await page
    .getByRole("dialog")
    .getByText(/Station reopens/)
    .click();
  await expect(page.getByRole("dialog")).toContainText("granite benchmark");
});

test("full history pages through a cluster without expanding the timeline", async ({ page }) => {
  await page.getByRole("button", { name: "Full history" }).click();
  const cluster = page.locator('[data-kind="cluster"]').first();
  await cluster.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /Granite benchmark/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Show more" }).click();
  await expect(dialog.getByRole("button", { name: /Station reopens/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /Channel survey/ })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(cluster).toBeFocused();
});

test("a saved camera from the original playground reopens around its focal date", async ({
  page,
}) => {
  await page.goto("/?continuous#8847233.15151498002921600000.1");
  await expect(page.getByText("Buoy network")).toBeInViewport();
  await expect(page).toHaveURL(/#v3-\d+-/);
  await page.goto("/?continuous#v2-24-8847233.15151498002921600000.1");
  await page.reload();
  await expect(page.getByText("Buoy network")).toBeInViewport();
  await expect(page).toHaveURL(/#v3-\d+-/);
});

test("keyboard zoom retains a surviving card and falls back when a cluster splits", async ({
  page,
}) => {
  const region = page.locator(".scroll");
  const event = region.getByRole("button", { name: /Last winter watch/ });
  const surface = region.locator(".surface");
  const level = await surface.getAttribute("data-threshold");
  await event.focus();
  await page.keyboard.press("=");
  await expect(surface).not.toHaveAttribute("data-threshold", level!);
  await expect(event).toBeFocused();
  await page.keyboard.press("-");
  await expect(surface).toHaveAttribute("data-threshold", level!);
  await region.getByRole("button", { name: /1876.*Events through 1882/ }).focus();
  await page.keyboard.press("=");
  await expect(region).toBeFocused();
  await page.keyboard.press("-");
  await expect(surface).toHaveAttribute("data-threshold", level!);
});

test("fit uses the finest level that fits a short viewport", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 660 });
  await page.getByLabel("From").fill("1886");
  await page.getByLabel("To", { exact: true }).fill("1954");
  await page.getByRole("button", { name: "Fit years" }).click();
  await expect(page.locator(".surface")).toHaveAttribute("data-threshold", "24");
  await expect(page.getByText("Last winter watch")).toBeInViewport();
  await expect(page.getByText("Simultaneous events")).toBeInViewport();
});
