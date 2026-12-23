import { expect, test } from "vitest";
import {
  measure,
  place,
  createScale,
  normalizeRange,
  createTimelineController,
  type ViewportItem,
} from "./src/index";
const compact = { width: 240, height: 44 },
  frame = measure({ width: 350, height: 640, compact })!;
const range = { start: "1900", end: "2000" };
const points = (years: number[]): ViewportItem[] =>
  years.map((y) => ({
    kind: "event",
    event: { id: String(y), title: String(y), summary: "detail", time: { start: String(y) } },
  }));
test("sidebar budgets and navigation are independent", () => {
  expect(frame.maxItems).toBe(11);
  expect(measure({ width: 0, height: 640, compact })).toBeNull();
  const controller = createTimelineController({
    datasetId: "layout",
    version: "1",
    bounds: range,
    events: [],
  });
  controller.dispatch({ type: "brush", range: { start: "1910", end: "1920" } });
  const state = controller.getState();
  for (const r of [
    range,
    { start: "-13800000000", end: "-000001" },
    { start: "2000", end: "2000-01-01T00:00:00.001Z" },
  ]) {
    const scale = createScale(r, 640);
    const { start, end } = normalizeRange(r);
    expect(scale.invert(640)).toBe(end);
    expect(scale.project(start)).toBe(0);
    for (let i = 0; i <= 640; i++)
      expect(Math.abs(scale.project(scale.invert(i)) - i)).toBeLessThanOrEqual(
        end - start === 1n ? 320 : 1,
      );
  }
  expect(controller.getState()).toEqual(state);
});
test("compression buys titles only with proven gaps", () => {
  const items = points([1900, 1902, 1904, 1906, 1999]);
  const input = { frame, range, items };
  expect(place(input).labels.length).toBeGreaterThan(
    place({ ...input, spacing: "proportional" }).labels.length,
  );
  expect(
    place({ ...input, items: [...items, { kind: "cluster", range, count: 10 }] }).scale.segments,
  ).toHaveLength(1);
});
test("compact visibility precedes expansion", () => {
  const small = measure({ width: 350, height: 212, compact })!;
  const items = points([1900, 1933, 1966, 1999]);
  const result = place({
    frame: small,
    range,
    items,
    sizes: items.map(() => ({ compact, expanded: { width: 240, height: 70 } })),
  });
  expect(result.labels.map((l) => l.detail)).toEqual(Array(4).fill("compact"));
});

test("higher priority gets the one spare expansion", () => {
  const items = points([1920, 1970]);
  const last = items[1]!;
  if (last.kind !== "event") throw Error();
  items[1] = {
    kind: "event",
    event: {
      ...last.event,
      scores: {
        importance: 5,
        eventId: last.event.id,
        provenance: {
          datasetId: "a",
          datasetVersion: "v",
          rubricVersion: "1",
          engine: "a",
          engineVersion: "1",
        },
      },
    },
  };
  const input = {
    frame: measure({ width: 350, height: 126, compact })!,
    range,
    items,
    sizes: items.map(() => ({ compact, expanded: { width: 240, height: 70 } })),
  };
  const shown = place(input).labels;
  expect(shown.map((l) => l.id)).toEqual(
    place({ ...input, expand: false }).labels.map((l) => l.id),
  );
  expect(shown.map((l) => l.detail)).toEqual(["compact", "expanded"]);
});
for (const orientation of ["horizontal", "vertical"] as const)
  test(orientation + " brackets, ticks, and badge reservations", () => {
    const frame = measure({ width: 800, height: 640, compact, orientation })!;
    const span = (id: string, start: string, end: string): ViewportItem => ({
      kind: "event",
      event: {
        id,
        title: id,
        time: { start: start + "-01-01T00:00Z", end: end + "-01-01T00:00Z" },
      },
    });
    const items: ViewportItem[] = [
      span("context", "1890", "2001"),
      span("a", "1901", "1930"),
      span("b", "1910", "1940"),
      span("c", "1930", "1940"),
      ...points([1920]),
      {
        kind: "event",
        event: {
          title: "maybe",
          id: "maybe",
          time: { start: { earliest: "1950", latest: "1960" } },
        },
      },
      {
        kind: "group",
        start: "1970-01-01T00:00Z",
        range: { start: "1970", end: "1971" },
        count: 5,
      },
    ];
    const result = place({ frame, range, items, ticks: [{ date: "1970", width: 25, height: 14 }] });
    expect(result.marks[0]).toMatchObject({ before: true, after: true, slot: 0 });
    expect(result.labels.map((l) => l.id)).not.toContain("context");
    expect(result.marks.find((m) => m.event?.id === "c")?.slot).toBe(1);
    expect(result.overflow).toHaveLength(1);
    expect(result.marks.find((m) => m.event?.id === "maybe")).toMatchObject({
      uncertain: true,
      duration: false,
    });
    expect(result.ticks).toHaveLength(0);
  });

test("adaptive scale round trips and falls back on incomplete or wide views", () => {
  const items = points([1900, 1902, 1904, 1906, 1999]);
  const input = { frame, range, items };
  const result = place(input);
  expect(result.breaks.length).toBeGreaterThan(0);
  for (let x = 0; x <= 640; x++)
    expect(Math.abs(result.scale.project(result.scale.invert(x)) - x)).toBeLessThan(1);
  expect(place({ ...input, complete: false }).breaks).toHaveLength(0);
  expect(
    place({ ...input, frame: measure({ width: 18000, height: 640, compact })! }).breaks,
  ).toHaveLength(0);
});
