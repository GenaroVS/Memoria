import { expect, it } from "vitest";
import { createTimelineController, createTimelineCamera, normalizeRange } from "./src/index";
const bounds = { start: "1800", end: "2100" };
const brush = { start: "1860", end: "1980" };
const gaps = [
  normalizeRange({ start: "1870", end: "1900" }),
  normalizeRange({ start: "1910", end: "1960" }),
];
const controller = createTimelineCamera(bounds, gaps, 100);

it("fits the brush with two capped breaks and preserves true dates at each seam", () => {
  const c = controller.fit(brush, 700, 50);
  const { start, end } = normalizeRange(brush);
  expect(c.project(start)).toBe(50);
  expect(c.project(end)).toBeCloseTo(650, 2);
  expect(c.scale.breaks).toEqual(gaps);
  for (const gap of gaps) {
    expect(c.project(gap.end) - c.project(gap.start)).toBeCloseTo(100);
    for (const t of [
      gap.start - 1n,
      gap.start,
      (gap.end + gap.start) / 2n,
      gap.end,
      gap.end + 1n,
    ]) {
      expect(c.invert(c.project(t))).toBe(t);
    }
  }
});
it("preserves the focus through zoom, resize, scrolling and link restoration", () => {
  const c = controller.fit(brush, 700);
  const x = 137.25;
  const zoomed = c.zoomAt(x, 2);
  expect(zoomed.invert(x)).toBe(c.invert(x));
  const shifted = zoomed.scrollBy(300);
  expect(shifted.scale).toBe(zoomed.scale);
  expect(shifted.scrollBy(-300).snapshot()).toBe(zoomed.snapshot());
  const resized = shifted.resize(440);
  expect(resized.invert(220)).toBe(shifted.invert(350));
  expect(controller.restore(resized.snapshot(), 440)?.snapshot()).toBe(resized.snapshot());
  expect(controller.restore(resized.snapshot(), 700)?.invert(350)).toBe(shifted.invert(350));
});
it("reveals a selection inside a gap and clamps at both bounds", () => {
  const inside = controller.fit({ start: "1880", end: "1885" }, 500);
  expect(inside.scale.breaks).toHaveLength(0);
  const limits = normalizeRange(bounds);
  expect(inside.scrollBy(-1e6).invert(0)).toBe(limits.start);
  expect(inside.scrollBy(1e6).invert(500)).toBe(limits.end);
  expect(inside.scrollTo(gaps[1]!.end, 172).invert(172)).toBe(gaps[1]!.end);
});
it.each(["-000044", "+1000000000"])(
  "resolves milliseconds at %s across a billion-year domain",
  (year) => {
    const focus = { start: year + "-01-01T00:00:00.001Z", end: year + "-01-01T00:00:00.011Z" };
    const nav = createTimelineCamera({ start: "-1000000001", end: "+1000000001" });
    const c = nav.fit(focus, 1000);
    const t = normalizeRange(focus).start + 1n;
    expect(c.project(t)).toBeCloseTo(100);
    expect(c.invert(100)).toBe(t);
    expect(nav.restore(c.snapshot(), 1000)?.invert(100)).toBe(t);
    expect(c.zoomAt(100, 2).invert(100)).toBe(t);
  },
);
it("rejects untrusted links, invalid dimensions and overlapping coverage", () => {
  expect(controller.restore("invalid", 500)).toBeUndefined();
  expect(controller.restore("1.999999999999999999999999.1", 500)).toBeUndefined();
  expect(() => controller.fit(brush, 500, 250)).toThrow();
  expect(() => controller.fit(brush, 500).zoomAt(0, 0)).toThrow();
  expect(() => createTimelineCamera(bounds, [gaps[0]!, gaps[0]!])).toThrow();
});

it("commits a restored visible window through the controller brush contract", () => {
  const timeline = createTimelineController({
    datasetId: "camera",
    version: "1",
    bounds,
    events: [],
  });
  const moved = controller.fit(brush, 640).scrollBy(150).zoomAt(220, 2);
  const range = controller.restore(moved.snapshot(), 640)!.visibleRange();
  expect(timeline.dispatch({ type: "brush", range }).ok).toBe(true);
  expect(normalizeRange(timeline.getState().range)).toEqual({
    start: moved.invert(0),
    end: moved.invert(640),
  });
  expect(timeline.getState().scrollAnchor).toBe(range.start);
});

it("caps every interval in a complete point log and stops zooming at full detail", () => {
  const points = ["1800", "1810", "1820", "1900", "1901", "2100"];
  const spans = points.slice(1).map((end, i) => normalizeRange({ start: points[i]!, end }));
  const nav = createTimelineCamera(bounds, spans, 168);
  const c = nav.fit({ start: "1830", end: "1850" }, 500);
  expect(c.project(normalizeRange({ start: "1830", end: "1850" }).start)).toBeGreaterThan(0);
  const close = c.zoomAt(250, 1000);
  expect(close.scale.saturated).toBe(true);
  expect(close.zoomAt(200, 2).snapshot()).toBe(close.snapshot());
  expect(close.zoomAt(200, 0.5).scale.saturated).toBe(false);
  for (const s of spans) {
    expect(close.scale.project(s.end) - close.scale.project(s.start)).toBeCloseTo(168);
    expect(close.invert(close.project(s.start))).toBe(s.start);
  }
  expect(nav.restore(close.snapshot(), 500)?.snapshot()).toBe(close.snapshot());
});

it("reserves room for dense readings without creating compression breaks", () => {
  const first = normalizeRange({ start: "1800", end: "1801" });
  const nav = createTimelineCamera(bounds, [{ ...first, minimumPixels: 68 }, gaps[0]!], 100);
  const camera = nav.atWidth(3000, 600);
  expect(camera.project(first.end)).toBeCloseTo(68);
  expect(camera.scale.breaks).toEqual([gaps[0]]);
  for (const t of [first.start, (first.start + first.end) / 2n, first.end, gaps[0]!.end]) {
    expect(camera.invert(camera.project(t))).toBe(t);
  }
  expect(nav.fit(bounds, 600).scale.size).toBeCloseTo(600, 2);
  expect(() => nav.fit(bounds, 50)).toThrow();
  expect(() => createTimelineCamera(bounds, [{ ...first, minimumPixels: 101 }], 100)).toThrow();
});
