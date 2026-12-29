import { expect, test } from "vitest";
import {
  measure,
  place,
  createScale,
  normalizeRange,
  createTimelineController,
  createMemoryProvider,
  formatEventTime,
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
  const input = { frame, range, items, complete: true };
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
  const input = { frame, range, items, complete: true };
  const result = place(input);
  expect(result.breaks.length).toBeGreaterThan(0);
  for (let x = 0; x <= 640; x++)
    expect(Math.abs(result.scale.project(result.scale.invert(x)) - x)).toBeLessThan(1);
  expect(place({ ...input, complete: false }).breaks).toHaveLength(0);
  expect(
    place({ ...input, frame: measure({ width: 18000, height: 640, compact })! }).breaks,
  ).toHaveLength(0);
});
test("one measured badge strip retains counts and exact anchors after rebudgeting", async () => {
  const frame = measure({ width: 640, height: 640, compact })!;
  const provider = createMemoryProvider({
    datasetId: "groups",
    version: "1",
    bounds: range,
    events: Array.from({ length: 44 }, (_, i) => ({
      id: String(i),
      title: "record",
      time: { start: 1900 + 4 * Math.floor(i / 2) + "-01-01T00:00Z" },
    })),
  });
  async function view(maxItems: number) {
    const r = await provider.getViewport({ range, maxItems });
    if (!r.ok) throw Error();
    return place({
      frame,
      range,
      items: r.value,
      badges: r.value.map(() => ({ width: 24, height: 28 })),
    });
  }
  const first = await view(frame.maxItems);
  expect(first.retryMaxItems).toBe(16);
  const result = await view(first.retryMaxItems!);
  expect(result.marks.reduce((n, m) => n + (m.item.kind === "event" ? 1 : m.item.count), 0)).toBe(
    44,
  );
  expect(result.badges.length).toBe(result.marks.length);
  let cursor = 0;
  for (const b of result.badges) {
    expect(b.at).toBeGreaterThanOrEqual(cursor);
    expect(b.at + b.span).toBeLessThanOrEqual(640);
    expect(b.anchor).toBe(result.scale.project(result.marks[b.index]!.start));
    cursor = b.at + b.span + 12;
  }
});
test("compression requires explicit coverage and excludes aggregated approximations", async () => {
  const items = points([1900, 1902, 1904, 1906, 1999]);
  expect(place({ frame, range, items }).breaks).toHaveLength(0);
  const start = "1907-01-01T00:00Z";
  for (const [count, budget, kind] of [
    [1, 2, "event"],
    [2, 2, "group"],
    [3, 1, "cluster"],
  ] as const) {
    const p = createMemoryProvider({
      datasetId: "uncertain",
      version: "1",
      events: [
        { id: "a", title: "a", time: { start, end: { value: "1910", approximate: true } } },
        { id: "b", title: "b", time: { start } },
        { id: "c", title: "c", time: { start: "1908" } },
      ].slice(0, count),
    });
    const r = await p.getViewport({ range, maxItems: budget });
    if (!r.ok) throw Error();
    expect(r.value[0]?.kind).toBe(kind);
    expect(
      place({ frame, range, complete: true, items: [...items, ...r.value] }).breaks,
    ).toHaveLength(0);
  }
});
for (const orientation of ["horizontal", "vertical"] as const)
  test("bounded endpoints are independent " + orientation, () => {
    const frame = measure({ orientation, width: 640, height: 640, compact })!;
    const start = { earliest: "1899", latest: "1902" },
      end = { earliest: "1990", latest: "2001" };
    for (const time of [
      { start, end },
      { start, end: "1990" },
      { start: "1900", end },
      { start },
    ]) {
      const r = place({
        range,
        frame,
        items: [{ kind: "event", event: { id: "a", title: "a", time } }],
      });
      const m = r.marks[0]!;
      expect(m.startUncertainty).toEqual(
        time.start === start
          ? { from: 0, to: r.scale.project(normalizeRange({ start: "1903", end: "1904" }).start) }
          : undefined,
      );
      expect(m.endUncertainty).toEqual(
        time.end === end
          ? { from: r.scale.project(normalizeRange({ start: "1990", end: "1991" }).start), to: 640 }
          : undefined,
      );
    }
  });
test("formatting preserves precision at both endpoints", () => {
  expect(
    formatEventTime({
      start: { value: "1900", precision: "century" },
      end: { value: "2000", approximate: true },
    }),
  ).toBe("1900 (century) – Approx. 2000");
});

test("badge wording grows within free space without moving neighboring counts or ticks", () => {
  const items: ViewportItem[] = [
    { kind: "cluster", count: 5, range: { start: "1950", end: "1955" } },
  ];
  const horizontal = measure({ width: 1000, height: 240, compact, orientation: "horizontal" })!;
  const variants = {
    width: 40,
    height: 28,
    compact: { width: 150, height: 28 },
    expanded: { width: 300, height: 28 },
  };
  const plan = (year: string) =>
    place({
      frame: horizontal,
      range,
      items,
      badges: [variants],
      ticks: [{ date: year, width: 20, height: 12 }],
    });
  for (const [year, detail] of [
    ["1955", "minimal"],
    ["1962", "compact"],
    ["1980", "expanded"],
  ] as const) {
    const result = plan(year);
    expect(result.badges[0]?.detail).toBe(detail);
    expect(result.ticks).toHaveLength(1);
  }
  const mixed = place({
    frame: horizontal,
    range,
    items: [...items, ...points([1955])],
    badges: [variants],
  });
  expect(mixed.badges[0]?.detail).toBe("minimal");
  expect(mixed.labels).toHaveLength(1);
});
