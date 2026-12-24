import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import fc from "fast-check";
import {
  createMemoryProvider,
  measure,
  place,
  type EventProvider,
  type ProviderResult,
  type EventQuery,
  type TimelineEvent,
  type TimeRange,
} from "@memoria/core";
import { generate, distributions, type Config } from "./data.ts";
import { reference, windowOf } from "./reference.ts";

export async function read<T>(result: ProviderResult<T>) {
  const response = await result;
  if (!response.ok) throw Error(response.code);
  return response.value;
}
export async function windows(p: EventProvider) {
  return (await read(p.getOverview({ maxBuckets: 16 }))).buckets.map((b) => b.range);
}
export async function walk(
  p: EventProvider,
  query: EventQuery,
  limit: number,
  expected: readonly TimelineEvent[],
) {
  let cursor: string | undefined;
  let count = 0,
    pages = 0;
  do {
    const page = await read(p.getPage({ ...query, limit, cursor }));
    pages++;
    assert(
      page.events.length <= limit && (!page.nextCursor || page.events.length > 0),
      "Invalid page size",
    );
    for (const event of page.events) {
      assert(event.id === expected[count]?.id, "Unexpected ID at offset " + count);
      count++;
    }
    cursor = page.nextCursor;
  } while (cursor);
  assert.equal(count, expected.length);
  return { pages, count };
}
async function compare(
  p: EventProvider,
  events: readonly TimelineEvent[],
  index: number,
  budget: number,
  limit: number,
) {
  const scan = reference(events);
  const sample = events[index % events.length];
  const filters = {
    categories: sample?.categories?.slice(0, 1),
    tags: sample?.tags?.slice(0, 1),
    search: sample?.title.slice(0, 2),
  };
  const overview = await read(p.getOverview({ maxBuckets: 12, filters }));
  for (const b of overview.buckets)
    assert.equal(b.count, scan({ range: b.range, filters }).length, "Bucket mismatch");
  const ranges = await windows(p);
  const range = windowOf(ranges, index % ranges.length, 1 + (budget % ranges.length));
  for (const query of [
    { range: p.snapshot.bounds },
    { range },
    { range: p.snapshot.bounds, filters },
    { range, filters },
  ]) {
    const expected = scan(query);
    await walk(p, query, limit, expected);
    const ids = new Set(expected.map((e) => e.id));
    const first = await read(p.getViewport({ ...query, maxItems: budget }));
    for (const maxItems of [budget, budget * 2]) {
      const items = await read(
        p.getViewport({ ...query, maxItems, weights: { importance: 0, relevance: 3 } }),
      );
      assert(items.length <= maxItems);
      const frame = measure({
        width: index % 2 ? 350 : 1040,
        height: 640,
        compact: { width: 240, height: 44 },
      })!;
      const input = { frame, range: query.range, items, complete: p.completeCoverage };
      const geometry = place(input);
      assert.deepEqual(geometry.labels, place(input).labels);
      for (const l of geometry.labels) {
        assert(
          l.x >= 0 &&
            l.y >= 0 &&
            l.x + l.width <= frame.width + 1e-8 &&
            l.y + l.height <= frame.height + 1e-8,
        );
      }
      const visible = new Set<string>();
      let count = 0;
      for (const item of items) {
        if (item.kind !== "event") {
          assert(item.count > 1);
          count += item.count;
        } else {
          assert(ids.has(item.event.id) && !visible.has(item.event.id));
          visible.add(item.event.id);
          count++;
        }
      }
      assert.equal(count, expected.length);
      if (expected.length <= maxItems) assert(!items.some((i) => i.kind === "cluster"));
    }
    assert(
      isDeepStrictEqual(first, await read(p.getViewport({ ...query, maxItems: budget }))),
      "Reweight changed original viewport",
    );
  }
  return overview.buckets.length;
}

export async function correctness(
  p: EventProvider,
  events: readonly TimelineEvent[],
  config: Config,
  runs: number,
) {
  const buckets = await compare(p, events, 3, 5, 37);
  await fc.assert(
    fc.asyncProperty(
      fc.record({
        seed: fc.nat(),
        events: fc.integer({ min: 1, max: 90 }),
        distribution: fc.constantFrom(...distributions.filter((d) => d !== "malformed")),
        budget: fc.integer({ min: 1, max: 20 }),
        limit: fc.integer({ min: 1, max: 17 }),
        index: fc.nat(100),
      }),
      async ({ budget, limit, index, ...params }) => {
        const data = generate({ ...config, ...params });
        const before = JSON.stringify(data);
        const provider = createMemoryProvider(data);
        assert.equal(provider.issues.length, 0);
        await compare(provider, data.events, index, budget, limit);
        assert.equal(JSON.stringify(data), before);
      },
    ),
    { seed: config.seed, numRuns: runs },
  );
  return { buckets, propertyRuns: runs, seed: config.seed };
}

export async function journey(p: EventProvider, events: readonly TimelineEvent[]) {
  const steps: Record<string, number> = {};
  async function step<T>(name: string, fn: () => Promise<T>) {
    const t = performance.now();
    const result = await fn();
    steps[name] = performance.now() - t;
    return result;
  }
  const ranges = await step("overview", () => windows(p));
  const scan = reference(events);
  async function view(range: TimeRange) {
    const items = await read(p.getViewport({ range, maxItems: 6 }));
    const expected = scan({ range });
    assert(items.length <= 6);
    assert.equal(
      items.reduce((n, item) => n + (item.kind !== "event" ? item.count : 1), 0),
      expected.length,
    );
    return items;
  }
  const initial = await step("wide", () => view(p.snapshot.bounds));
  const anchor = ranges.findIndex((range) => scan({ range }).length > 0);
  const focus = windowOf(ranges, Math.max(0, anchor), 1);
  await step("brush", () => view(windowOf(ranges, Math.max(0, anchor), 4)));
  await step("zoom", () => view(focus));
  await step("pan", () => view(windowOf(ranges, Math.max(0, anchor + 1) % ranges.length, 1)));
  const event = scan({ range: focus })[0] ?? events[0];
  if (event) {
    const filters = { search: event.title, categories: event.categories };
    await step("filter", () => walk(p, { filters }, 17, scan({ filters })));
    const detail = await step("detail", () => read(p.getEvent(event.id)));
    assert(
      detail.id === event.id &&
        detail.title === event.title &&
        isDeepStrictEqual(detail.scores, event.scores),
      "Detail mismatch",
    );
  }
  await step("scrub", async () => {
    for (const range of ranges) await view(range);
    for (let maxBuckets = 1; maxBuckets <= 7; maxBuckets++)
      await read(p.getOverview({ maxBuckets }));
    assert(isDeepStrictEqual(ranges, await windows(p)));
  });
  assert(isDeepStrictEqual(initial, await step("reset", () => view(p.snapshot.bounds))));
  for (const [result, code] of [
    [await p.getPage({ limit: 0 }), "invalid-query"],
    [await p.getPage({ limit: 1, cursor: "bad" }), "stale-cursor"],
    [await p.getViewport({ range: focus, maxItems: 1 }, AbortSignal.abort()), "aborted"],
    [await p.getEvent(""), "not-found"],
  ] as const)
    assert(!result.ok && result.code === code, "Expected " + code);
  const expected = scan();
  const first = await read(p.getPage({ limit: 1 }));
  if (expected.length > 1) {
    assert(first.nextCursor);
    const replay = await read(p.getPage({ limit: 1 }));
    assert(replay.nextCursor === first.nextCursor, "Unstable cursor");
    const stale = await p.getPage({
      limit: 1,
      cursor: first.nextCursor,
      filters: { search: "changed" },
    });
    assert(!stale.ok && stale.code === "stale-cursor");
  }
  const traversal = await step("scan", () => walk(p, {}, 7, expected));
  return { stepsMs: steps, ...traversal };
}
