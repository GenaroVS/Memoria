// Full-sort oracle from a14a4e8 for differential tests.
import type { EventSummary, TimelineEvent } from "./src/events.js";
import type { RankingWeights } from "./src/scores.js";
import type { ViewportItem } from "./src/provider.js";
import { formatInstant, type Interval } from "./src/temporal.js";

function rank(event: TimelineEvent, weights: RankingWeights) {
  const s = event.scores;
  if (!s) return 0;
  const importance = s.override?.importance ?? s.importance;
  return (
    ((importance ?? 0) / 5) * (weights.importance ?? 1) +
    (s.relevance ?? 0) * (weights.relevance ?? 1) +
    (s.influence ?? 0) * (weights.influence ?? 1) +
    (s.statistical ?? 0) * (weights.statistical ?? 1)
  );
}

function individual(event: TimelineEvent): ViewportItem {
  const { id, title, time, summary, categories, tags, entities, scores } = event;
  const visible: EventSummary = { id, title, time, summary, categories, tags, entities, scores };
  return { kind: "event", event: visible };
}

type Row = Interval & { event: TimelineEvent };

export function referenceViewport(
  rows: Row[],
  range: Interval,
  limit: number,
  weights: RankingWeights = {},
): ViewportItem[] {
  if (rows.length <= limit) return rows.map((r) => individual(r.event));
  // Reserve one slot per occupied time bin, then promote high-ranked events.
  const bins = BigInt(Math.max(1, Math.floor(limit / 2)));
  const groups = new Map<bigint, Row[]>();
  for (const row of rows) {
    const bin =
      row.start <= range.start
        ? 0n
        : ((row.start - range.start) * bins) / (range.end - range.start);
    const group = groups.get(bin);
    if (group) group.push(row);
    else groups.set(bin, [row]);
  }
  let remaining = limit - groups.size;
  const promoted = new Set<Row>();
  const candidates = [];
  for (const group of groups.values()) {
    if (group.length === 1) continue;
    for (const row of group) candidates.push({ row, score: rank(row.event, weights), group });
  }
  const counts = new Map<Row[], number>();
  for (const { row, group } of candidates.sort((a, b) => b.score - a.score)) {
    if (!remaining) break;
    const used = counts.get(group) ?? 0;
    if (used >= group.length - 1) continue;
    promoted.add(row);
    counts.set(group, used + 1);
    remaining--;
  }
  const items: ViewportItem[] = [];
  for (const group of groups.values()) {
    const rest = group.filter((r) => !promoted.has(r));
    for (const row of group) {
      if (promoted.has(row) || rest.length === 1) items.push(individual(row.event));
      else if (row === rest[0]) {
        const start = row.start < range.start ? range.start : row.start;
        const end = rest.reduce((max, r) => (r.end > max ? r.end : max), row.end);
        items.push({
          kind: "cluster",
          count: rest.length,
          range: {
            start: formatInstant(start),
            end: formatInstant(end > range.end ? range.end : end),
          },
        });
      }
    }
  }
  return items;
}
