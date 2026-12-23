import { referenceViewport } from "./reference-viewport.js";
import { expect, test } from "vitest";
import {
  createMemoryProvider,
  normalizeRange,
  normalizeEventTime,
  type Filters,
  type ProviderResult,
  type TimelineEvent,
} from "./src/index.js";

const base = { datasetId: "history", version: "1" };
const event = (id: string, start: string, end?: string): TimelineEvent => ({
  id,
  title: id,
  time: end ? { start, end } : { start },
});
const events = [
  event("b", "2024-02-01"),
  event("a", "2024-02-01"),
  event("span", "2020", "2025"),
  event("outside", "2024-03"),
];
const range = { start: "2024-02", end: "2024-03" };
async function read<T>(result: ProviderResult<T>) {
  const response = await result;
  if (!response.ok) throw new Error(response.code);
  return response.value;
}
test("derives bounds and finds an overlapping duration with stable ordering", async () => {
  const provider = createMemoryProvider({ ...base, events });
  expect(normalizeRange(provider.snapshot.bounds)).toEqual(
    normalizeRange({ start: "2020", end: "2026" }),
  );
  const page = await read(provider.getPage({ range, limit: 10 }));
  expect(page.events.map((e) => e.id)).toEqual(["span", "a", "b"]);
  expect(await read(provider.getEvent("b"))).toEqual(events[0]);
});
test("resumes filtered pages at equal timestamps and rejects stale cursors", async () => {
  const data = {
    ...base,
    events: events.map((e, i) => ({
      ...e,
      categories: ["Release"],
      tags: i < 2 ? ["a"] : ["b"],
      summary: "Preview",
    })),
  };
  const provider = createMemoryProvider(data);
  const query = {
    limit: 1,
    filters: { search: "PREVIEW", categories: ["Release", "Other"], tags: ["a"] },
  };
  const first = await read(provider.getPage(query));
  expect(first.events.map((e) => e.id)).toEqual(["a"]);
  expect(first.nextCursor).toBeTruthy();
  const next = { ...query, cursor: first.nextCursor };
  const last = await read(provider.getPage(next));
  expect(last.events.map((e) => e.id)).toEqual(["b"]);
  expect(last.nextCursor).toBeUndefined();
  expect(await provider.getPage({ ...next, range })).toMatchObject({ code: "stale-cursor" });
  expect(await createMemoryProvider({ ...data, version: "2" }).getPage(next)).toMatchObject({
    code: "stale-cursor",
  });
});
test("overview counts intersecting spans in each bucket and retains filter options", async () => {
  const provider = createMemoryProvider({
    ...base,
    bounds: { start: "2024-01-30", end: "2024-02-03" },
    events: events.slice(0, 3).map((e, i) => ({ ...e, tags: [i === 2 ? "long" : "short"] })),
  });
  const overview = await read(provider.getOverview({ maxBuckets: 2 }));
  expect(overview.buckets.map((b) => b.count)).toEqual([1, 3]);
  expect(overview.buckets[0]?.range.end).toBe(overview.buckets[1]?.range.start);
  const filtered = await read(
    provider.getOverview({ maxBuckets: 2, filters: { tags: ["short"] } }),
  );
  expect(filtered.buckets.map((b) => b.count)).toEqual([0, 2]);
  expect(filtered.tags).toEqual(["long", "short"]);
});
test("viewport promotes an individual summary and counts only remaining matches", async () => {
  const scores = {
    eventId: "b",
    importance: 5 as const,
    provenance: {
      datasetId: "history",
      datasetVersion: "1",
      engine: "test",
      engineVersion: "1",
      rubricVersion: "1",
    },
  };
  const provider = createMemoryProvider({
    ...base,
    events: [{ ...events[0]!, scores, significance: "private detail" }, ...events.slice(1)],
  });
  const visible = await read(provider.getViewport({ range, maxItems: 2 }));
  expect(visible).toHaveLength(2);
  const promoted = visible.find((i) => i.kind === "event");
  expect(promoted?.event.id).toBe("b");
  expect(promoted?.event).not.toHaveProperty("significance");
  expect(visible.find((i) => i.kind === "cluster")?.count).toBe(2);
  expect(await read(provider.getViewport({ range, maxItems: 1 }))).toMatchObject([
    { kind: "cluster", count: 3 },
  ]);
  expect(
    await read(provider.getViewport({ range, maxItems: 3, filters: { search: "span" } })),
  ).toMatchObject([{ kind: "event", event: { id: "span" } }]);
});
test("reports cancellation, invalid ranges, limits and missing IDs as results", async () => {
  const p = createMemoryProvider({ ...base, events });
  const signal = AbortSignal.abort();
  for (const result of [
    p.getPage({ limit: 1 }, signal),
    p.getEvent("a", signal),
    p.getOverview({ maxBuckets: 5 }, signal),
    p.getViewport({ range, maxItems: 2 }, signal),
  ]) {
    expect(await result).toMatchObject({ ok: false, code: "aborted" });
  }
  expect(await p.getEvent("missing")).toMatchObject({ code: "not-found" });
  expect(await p.getPage({ limit: 0 })).toMatchObject({ code: "invalid-query" });
  expect(await p.getOverview({ maxBuckets: 1.5 })).toMatchObject({ code: "invalid-query" });
  expect(await p.getViewport({ range, maxItems: 2, weights: { importance: -1 } })).toMatchObject({
    code: "invalid-query",
  });
  expect(await p.getPage({ limit: 3, range: { start: "bad", end: "2026" } })).toMatchObject({
    code: "invalid-query",
  });
});
test("retains a stable snapshot and reports skipped rows", async () => {
  const metadata = { nested: { id: "original" } };
  const row = { ...event("a", "0000"), metadata };
  const provider = createMemoryProvider({ ...base, events: [row, row, event("bad", "invalid")] });
  metadata.nested.id = "changed";
  expect((await read(provider.getEvent("a"))).metadata).toEqual({ nested: { id: "original" } });
  expect(provider.issues.map((i) => i.code)).toEqual(["duplicate-id", "invalid-time"]);
  expect(Object.isFrozen(await read(provider.getEvent("a")))).toBe(true);
  expect(normalizeRange(provider.snapshot.bounds)).toEqual(
    normalizeRange({ start: "0000", end: "0001" }),
  );
});
test("a headless scan includes the entire dataset even outside the initial bounds", async () => {
  const p = createMemoryProvider({ ...base, bounds: range, events });
  const all = await read(p.getPage({ limit: 5 }));
  expect(all.events.map((e) => e.id)).toEqual(["span", "a", "b", "outside"]);
});

test("paginates 10,000 tied events once and bounds dense viewport output", async () => {
  const events = Array.from({ length: 10000 }, (_, i) =>
    event(String(i).padStart(5, "0"), "2024-02-01"),
  );
  const provider = createMemoryProvider({ ...base, events });
  const ids: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await read(provider.getPage({ limit: 113, cursor }));
    ids.push(...page.events.map((e) => e.id));
    cursor = page.nextCursor;
  } while (cursor && ids.length <= events.length);
  expect(ids).toEqual(events.map((e) => e.id));
  const visible = await read(provider.getViewport({ range, maxItems: 32 }));
  expect(visible).toHaveLength(32);
  expect(visible.reduce((n, v) => n + (v.kind === "cluster" ? v.count : 1), 0)).toBe(10000);
});

test("deep time and exact offsets round trip through derived bucket ranges", async () => {
  const p = createMemoryProvider({
    ...base,
    events: [event("early", "-13800000000"), event("late", "2024-03-01T03:00:00.001+03:00")],
  });
  const full = normalizeRange(p.snapshot.bounds);
  expect(full).toEqual(normalizeRange({ start: "-13800000000", end: "2024-03-01T00:00:00.002Z" }));
  const overview = await read(p.getOverview({ maxBuckets: 7 }));
  expect(overview.buckets.map((b) => b.count)).toEqual([1, 0, 0, 0, 0, 0, 1]);
});

test("an empty dataset with bounds has zero density and no pages to resume", async () => {
  const p = createMemoryProvider({ ...base, bounds: range, events: [] });
  expect(await read(p.getPage({ limit: 5 }))).toEqual({ events: [] });
  expect((await read(p.getOverview({ maxBuckets: 3 }))).buckets.map((b) => b.count)).toEqual([
    0, 0, 0,
  ]);
  expect(await read(p.getViewport({ range, maxItems: 2 }))).toEqual([]);
});

test("overview unions index hits once, intersects filters and respects snapshot bounds", async () => {
  const provider = createMemoryProvider({
    ...base,
    bounds: range,
    events: [
      { ...event("span", "2020", "2025"), categories: ["A", "B"], tags: ["x", "y"] },
      { ...event("first", "2024-02-01"), categories: ["A"], tags: ["z"] },
      { ...event("last", "2024-02-28"), categories: ["C"], tags: ["y"] },
      { ...event("outside", "2024-03"), categories: ["B"], tags: ["x"] },
    ],
  });
  async function counts(filters: Filters) {
    const overview = await read(provider.getOverview({ maxBuckets: 2, filters }));
    return overview.buckets.map((bucket) => bucket.count);
  }
  const categories = ["A", "B", "missing"];
  const tags = ["x", "y"];
  expect(await counts({ categories })).toEqual([2, 1]);
  expect(await counts({ tags })).toEqual([1, 2]);
  expect(await counts({ categories, tags })).toEqual([1, 1]);
  expect(await counts({ categories, tags: ["y"], search: "last" })).toEqual([0, 0]);
  expect(await counts({ categories, search: "FIRST" })).toEqual([1, 0]);
  expect(await counts({ tags: ["missing"] })).toEqual([0, 0]);
});

test("bounded selection matches full promotion sort including clipped cluster extents", async () => {
  const data = Array.from({ length: 180 }, (_, i): TimelineEvent => {
    const id = String(i);
    return {
      id,
      title: "Entry " + i,
      time: { start: String(1990 + ((i * 19) % 32)), end: String(2023 + (i % 12)) },
      categories: [i % 2 ? "a" : "b"],
      tags: [String(i % 3)],
      scores:
        i % 4
          ? {
              eventId: id,
              provenance: {
                datasetId: base.datasetId,
                datasetVersion: base.version,
                engine: "test",
                engineVersion: "1",
                rubricVersion: "1",
              },
              importance: i % 5 ? 2 : 5,
              relevance: (i % 3) / 3,
              influence: i % 2,
              statistical: 0.2,
              ...(i % 7 ? {} : { override: { importance: 5, rationale: "test" } }),
            }
          : undefined,
    };
  });
  const provider = createMemoryProvider({ ...base, events: data });
  expect(provider.issues).toEqual([]);
  const range = { start: "2001", end: "2030" };
  for (const filters of [undefined, { categories: ["b"], tags: ["1"], search: "entry" }]) {
    const visible = (await read(provider.getPage({ limit: 200, range, filters }))).events.map(
      (event) => ({ event, ...normalizeEventTime(event.time) }),
    );
    for (const weights of [
      undefined,
      { importance: 0, relevance: 3, influence: 0 },
      { importance: 0, relevance: 0, influence: 0, statistical: 0 },
    ]) {
      for (const maxItems of [1, 2, 3, 5, 9, 16, 40, 79, 181]) {
        expect(await read(provider.getViewport({ range, maxItems, weights, filters }))).toEqual(
          referenceViewport(visible, normalizeRange(range), maxItems, weights),
        );
      }
    }
  }
});

test("overview counts match linear intersection through eviction and filter changes", async () => {
  const bounds = { start: "2000", end: "2004" };
  const middle = "2001-12-31T12:00:00.000Z";
  const data: TimelineEvent[] = [
    event("before", "1998", "2000-01-01T00:00:00Z"),
    event("left", "1999", middle),
    event("point", middle),
    event("right", middle, "2006"),
    event("outside", "2004"),
    { id: "uncertain", title: "uncertain", time: { start: { earliest: "2000", latest: "2003" } } },
    event("deep", "-13800000000", "2001"),
  ].map((e, i) => ({ ...e, categories: [i % 2 ? "a" : "b"], tags: [i % 3 ? "yes" : "no"] }));
  for (const start of ["2000", "-13800000000"]) {
    const provider = createMemoryProvider({ ...base, bounds: { ...bounds, start }, events: data });
    expect(provider.issues).toEqual([]);
    for (const filters of [
      undefined,
      { categories: ["a"], tags: ["yes"], search: "e" },
      { categories: ["b"] },
      { categories: ["a", "b"] },
      { search: "e" },
      undefined,
    ]) {
      for (const maxBuckets of [2, 3, 4, 5, 8, 13, 2]) {
        const { buckets } = await read(provider.getOverview({ maxBuckets, filters }));
        expect(buckets).toHaveLength(maxBuckets);
        for (const bucket of buckets) {
          const { start, end } = normalizeRange(bucket.range);
          expect(bucket.count).toBe(
            data.filter((e) => {
              const time = normalizeEventTime(e.time);
              return (
                time.start < end &&
                time.end > start &&
                (!filters?.categories || filters.categories.includes(e.categories![0]!)) &&
                (!filters?.tags || filters.tags.includes(e.tags![0]!)) &&
                (!filters?.search || [e.title, ...e.tags!].join("\n").includes(filters.search))
              );
            }).length,
          );
        }
      }
    }
  }
});

test("shared snapshot labels stay isolated from callers and other versions", async () => {
  const categories = ["initial"];
  const tags = ["first"];
  const events = ["a", "b"].map((id) => ({ ...event(id, "2000"), categories, tags }));
  const original = createMemoryProvider({ ...base, events });
  categories[0] = "changed";
  tags.push("second");
  const updated = createMemoryProvider({ ...base, version: "2", events });
  for (const [provider, count] of [
    [original, 2],
    [updated, 0],
  ] as const) {
    const filters = { categories: ["initial"], tags: ["first"] };
    expect((await read(provider.getOverview({ maxBuckets: 1, filters }))).buckets[0]?.count).toBe(
      count,
    );
    expect((await read(provider.getPage({ limit: 5, filters }))).events).toHaveLength(count);
  }
  const saved = await read(original.getEvent("a"));
  expect(saved.tags).toEqual(["first"]);
  expect(Object.isFrozen(saved.categories)).toBe(true);
  expect(Object.isFrozen(saved.tags)).toBe(true);
});
