import type { EventSummary, TimelineEvent } from "./events.js";
import type { RankingWeights } from "./scores.js";
import type { ViewportItem } from "./provider.js";
import { formatInstant, type Interval } from "./temporal.js";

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

interface Group {
  count: number;
  first: number;
  end: bigint;
}
interface Candidate {
  index: number;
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
  function reserve(group: Group, i: number) {
    group.first = Math.min(group.first, i);
    if (rows[i]!.end > group.end) group.end = rows[i]!.end;
  }
  visit((i) => {
    const row = rows[i]!;
    const bin = row.start <= range.start ? 0n : ((row.start - range.start) * bins) / width;
    if (bin !== last) {
      last = bin;
      groups.push({ count: 0, first: Infinity, end: range.start });
    }
    const group = groups[groups.length - 1]!;
    group.count++;
    const score = rank(row.event, weights);
    if (heap.length < limit) {
      heap.push({ index: i, score, group });
      if (heap.length === limit)
        for (let j = Math.floor(limit / 2) - 1; j >= 0; j--) siftDown(heap, j);
    } else if (score > heap[0]!.score) {
      const worst = heap[0]!;
      reserve(worst.group, worst.index);
      heap[0] = { index: i, score, group };
      siftDown(heap, 0);
    } else reserve(group, i);
  });
  if (heap.length < limit) return heap.map(({ index }) => individual(rows[index]!.event));
  let remaining = limit - groups.length;
  const output: { index: number; item: ViewportItem }[] = [];
  for (const { index, group } of heap.sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (remaining && group.count > 1) {
      remaining--;
      group.count--;
      output.push({ index, item: individual(rows[index]!.event) });
    } else reserve(group, index);
  }
  for (const { first, count, end } of groups) {
    const row = rows[first]!;
    output.push({
      index: first,
      item:
        count === 1
          ? individual(row.event)
          : {
              kind: "cluster",
              count,
              range: {
                start: formatInstant(row.start < range.start ? range.start : row.start),
                end: formatInstant(end > range.end ? range.end : end),
              },
            },
    });
  }
  return output.sort((a, b) => a.index - b.index).map((r) => r.item);
}
