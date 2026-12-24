import {
  normalizeRange,
  measure as measureFrame,
  place,
  type EventProvider,
  type TimelineEvent,
} from "@memoria/core";
import { read, windows } from "./checks.ts";
import { windowOf } from "./reference.ts";
import { isDeepStrictEqual } from "node:util";
export function stats(times: number[]) {
  const sorted = [...times].sort((a, b) => a - b);
  const percentile = (n: number) => sorted[Math.ceil(n * sorted.length) - 1]!;
  const total = times.reduce((a, b) => a + b, 0);
  return {
    p50: percentile(0.5),
    p95: percentile(0.95),
    p99: percentile(0.99),
    opsPerSecond: total ? (1000 * times.length) / total : null,
  };
}
export async function benchmark(
  p: EventProvider,
  events: readonly TimelineEvent[],
  samples: number,
) {
  const ranges = await windows(p);
  const bounds = normalizeRange(p.snapshot.bounds);
  const initial = bounds.end - bounds.start >= 71n ? "overviewCold" : "overviewFirst";
  const times: Record<string, number[]> = {};
  async function measure<T>(name: string, fn: () => Promise<T>) {
    const t = performance.now();
    const value = await fn();
    (times[name] ??= []).push(performance.now() - t);
    return value;
  }
  for (let i = 0; i < samples; i++) {
    const maxBuckets = 64 + (i % 8);
    const range = windowOf(ranges, i % ranges.length, 1);
    const e = events[i % events.length];
    await measure(initial, () => read(p.getOverview({ maxBuckets })));
    await measure("overviewWarm", () => read(p.getOverview({ maxBuckets })));
    await measure("rangePage", () => read(p.getPage({ range, limit: 100 })));
    const viewport = await measure("viewport", () => read(p.getViewport({ range, maxItems: 40 })));
    const frame = measureFrame({ width: 1100, height: 640, compact: { width: 240, height: 44 } })!;
    await measure("placement", async () =>
      place({ range, frame, items: viewport, complete: p.completeCoverage }),
    );
    await measure("wide", () => read(p.getViewport({ range: p.snapshot.bounds, maxItems: 40 })));
    if (e) {
      const categories = [
        ...(e.categories ?? []),
        ...(events[(i + 1) % events.length]?.categories ?? []),
      ];
      if (categories.length) {
        await measure("overviewCategories", () =>
          read(p.getOverview({ maxBuckets, filters: { categories } })),
        );
      }
      if (e.categories?.length && e.tags?.length) {
        await measure("overviewIntersection", () =>
          read(p.getOverview({ maxBuckets, filters: { categories: e.categories, tags: e.tags } })),
        );
      }
      await measure("detail", () => read(p.getEvent(e.id)));
      await measure("filter", () =>
        read(p.getPage({ filters: { categories: e.categories, search: e.title }, limit: 100 })),
      );
    }
  }
  let cursor: string | undefined,
    count = 0;
  const t = performance.now();
  do {
    const page = await read(p.getPage({ limit: 1000, cursor }));
    count += page.events.length;
    if (count > events.length || (!page.events.length && page.nextCursor))
      throw Error("Invalid pagination");
    cursor = page.nextCursor;
  } while (cursor);
  if (count !== events.length) throw Error("Incomplete scan");
  const scanMs = performance.now() - t;
  return {
    scanMs,
    eventsPerSecond: (1000 * count) / scanMs,
    latencyMs: Object.fromEntries(Object.entries(times).map(([key, list]) => [key, stats(list)])),
  };
}
type Comparable = {
  workload: unknown;
  performance?: { latencyMs: Record<string, { p95: number }> };
};
export function compare(current: Comparable, previous: Comparable, threshold: number) {
  if (
    !current.performance ||
    !previous?.performance ||
    !isDeepStrictEqual(current.workload, previous.workload)
  )
    throw Error("Baseline requires identical performance workload and environment");
  const base = previous.performance;
  return Object.entries(current.performance.latencyMs).map(([operation, { p95 }]) => {
    const before = base.latencyMs[operation]?.p95;
    if (!before || !Number.isFinite(before) || before < 0)
      throw Error("Invalid baseline p95 for " + operation);
    const changePercent = (100 * (p95 - before)) / before;
    return { operation, changePercent, regression: changePercent > threshold };
  });
}
