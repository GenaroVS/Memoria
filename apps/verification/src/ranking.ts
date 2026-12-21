import type { EventProvider, EventSummary, RankingWeights, TimeRange } from "@memoria/core";
import { read, windows } from "./checks.ts";
import { reference, windowOf } from "./reference.ts";

export function grades(input: unknown, events: readonly EventSummary[]) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw Error("Expected grades keyed by event ID");
  const result = new Map<string, number>();
  for (const [id, g] of Object.entries(input)) {
    if (!Number.isInteger(g) || g < 0 || g > 5) throw Error("Expected integer grades from 0 to 5");
    result.set(id, g);
  }
  if (result.size !== events.length || events.some((e) => !result.has(e.id)))
    throw Error("Grade every event exactly once");
  return result;
}
function score(event: EventSummary, w: RankingWeights) {
  const s = event.scores;
  return (
    ((s?.override?.importance ?? s?.importance ?? 0) / 5) * (w.importance ?? 1) +
    (s?.influence ?? 0) * (w.influence ?? 1) +
    (s?.relevance ?? 0) * (w.relevance ?? 1) +
    (s?.statistical ?? 0) * (w.statistical ?? 1)
  );
}
export function metrics(top: number[], all: number[], k: number) {
  const relevant = (list: number[]) => list.filter((g) => g >= 4).length;
  const dcg = (list: number[]) => list.reduce((n, g, i) => n + (2 ** g - 1) / Math.log2(i + 2), 0);
  const ideal = dcg([...all].sort((a, b) => b - a).slice(0, k));
  return {
    precision: all.length ? relevant(top) / Math.min(k, all.length) : null,
    recall: relevant(all) ? relevant(top) / relevant(all) : null,
    ndcg: ideal ? dcg(top) / ideal : null,
  };
}
export async function ranking(
  p: EventProvider,
  events: readonly EventSummary[],
  k: number,
  labels?: Map<string, number>,
  custom?: RankingWeights,
) {
  const ranges = await windows(p);
  const pool = reference(events)({ range: p.snapshot.bounds });
  const categories = (items: readonly EventSummary[]) =>
    new Set(items.flatMap((e) => e.categories ?? [])).size;
  const strategies: Record<string, RankingWeights> = {
    chronological: { importance: 0, relevance: 0, influence: 0, statistical: 0 },
    importance: { relevance: 0, influence: 0, statistical: 0 },
    default: {},
  };
  if (custom) strategies.custom = custom;
  const results = [];
  for (const [strategy, weights] of Object.entries(strategies)) {
    async function select(range: TimeRange) {
      const items = await read(p.getViewport({ range, maxItems: 2 * k, weights }));
      return items
        .flatMap((i) => (i.kind === "event" ? [i.event] : []))
        .sort((a, b) => score(b, weights) - score(a, weights))
        .slice(0, k);
    }
    const top = await select(p.snapshot.bounds);
    const original = new Set(top.map((e) => e.id));
    const shifted = await select(windowOf(ranges, Math.min(1, ranges.length - 1), ranges.length));
    const overlap = shifted.filter((e) => original.has(e.id)).length;
    const union = original.size + shifted.length - overlap;
    const grade = (e: EventSummary) => labels!.get(e.id)!;
    results.push({
      strategy,
      selected: top.length,
      ...(labels
        ? metrics(top.map(grade), pool.map(grade), k)
        : { precision: null, recall: null, ndcg: null }),
      categoryCoverage: categories(pool) ? categories(top) / categories(pool) : null,
      stability: union ? overlap / union : null,
    });
  }
  return { k, custom, scored: pool.filter((e) => e.scores).length, results };
}
