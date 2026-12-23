import type { EventSummary, TimelineEvent } from "./events.js";
import type { RankingWeights } from "./scores.js";
import type { ViewportItem } from "./provider.js";
import { hasApproximation, exact, formatInstant, type Interval } from "./temporal.js";

export function rank(event: TimelineEvent, weights: RankingWeights) {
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

interface Group {
  uncertainCoverage?: boolean;
  count: number;
  first?: Candidate;
  total: number;
  end: bigint;
}
interface Candidate {
  uncertainCoverage: boolean;
  index: number;
  count: number;
  end: bigint;
  score: number;
  group: Group;
}

function better(a: Candidate, b: Candidate) {
  return a.score === b.score ? a.index < b.index : a.score > b.score;
}

// A worst-first heap keeps the best limit rows. Even if every occupied bin
// needs one of those rows reserved, enough candidates remain for promotion.
function siftDown(heap: Candidate[], i: number) {
  const item = heap[i]!;
  while (2 * i + 1 < heap.length) {
    let child = 2 * i + 1;
    if (child + 1 < heap.length && better(heap[child]!, heap[child + 1]!)) child++;
    if (!better(item, heap[child]!)) break;
    heap[i] = heap[child]!;
    i = child;
  }
  heap[i] = item;
}

export function viewport(
  rows: Row[],
  visit: (accept: (i: number) => void) => void,
  range: Interval,
  limit: number,
  weights: RankingWeights = {},
): ViewportItem[] {
  const bins = BigInt(Math.max(1, Math.floor(limit / 2)));
  const width = range.end - range.start;
  const groups: Group[] = [];
  const heap: Candidate[] = [];
  let last = -1n;

  function reserve(c: Candidate) {
    const g = c.group;
    if (!g.first || g.first.index > c.index) g.first = c;
    g.total += c.count;
    g.uncertainCoverage ||= c.uncertainCoverage;
    if (c.end > g.end) g.end = c.end;
  }
  function item(c: Candidate): ViewportItem {
    const row = rows[c.index]!;
    if (c.count === 1) return individual(row.event);
    const start = formatInstant(row.start);
    return {
      kind: "group",
      ...(c.uncertainCoverage ? { uncertainCoverage: true as const } : {}),
      start,
      count: c.count,
      range: { start, end: formatInstant(c.end) },
    };
  }
  function offer(c: Candidate) {
    c.group.count++;
    if (heap.length < limit) {
      heap.push(c);
      if (heap.length === limit)
        for (let j = Math.floor(limit / 2) - 1; j >= 0; j--) siftDown(heap, j);
    } else if (better(c, heap[0]!)) {
      reserve(heap[0]!);
      heap[0] = c;
      siftDown(heap, 0);
    } else reserve(c);
  }
  // Only one exact instant can be pending in the chronological traversal.
  let pending: Candidate | undefined;
  visit((i) => {
    const row = rows[i]!;
    if (pending && rows[pending.index]!.start !== row.start) {
      offer(pending);
      pending = undefined;
    }
    const bin = row.start <= range.start ? 0n : ((row.start - range.start) * bins) / width;
    if (bin !== last) {
      last = bin;
      groups.push({ count: 0, total: 0, end: range.start });
    }
    const c = {
      index: i,
      uncertainCoverage: hasApproximation(row.event.time),
      count: 1,
      end: row.end,
      score: rank(row.event, weights),
      group: groups[groups.length - 1]!,
    };
    if (!exact(row.event.time.start)) offer(c);
    else if (!pending) pending = c;
    else {
      pending.count++;
      pending.uncertainCoverage ||= c.uncertainCoverage;
      pending.score = Math.max(pending.score, c.score);
      if (c.end > pending.end) pending.end = c.end;
    }
  });
  if (pending) offer(pending);
  if (heap.length < limit) return heap.sort((a, b) => a.index - b.index).map(item);
  let remaining = limit - groups.length;
  const output: { index: number; item: ViewportItem }[] = [];
  for (const c of heap.sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (remaining && c.group.count > 1) {
      remaining--;
      c.group.count--;
      output.push({ index: c.index, item: item(c) });
    } else reserve(c);
  }
  for (const { first, total, count, end, uncertainCoverage } of groups) {
    const index = first!.index;
    const row = rows[index]!;
    output.push({
      index,
      item:
        count === 1
          ? item(first!)
          : {
              kind: "cluster",
              ...(uncertainCoverage ? { uncertainCoverage: true as const } : {}),
              count: total,
              range: {
                start: formatInstant(row.start < range.start ? range.start : row.start),
                end: formatInstant(end > range.end ? range.end : end),
              },
            },
    });
  }
  return output.sort((a, b) => a.index - b.index).map((r) => r.item);
}
