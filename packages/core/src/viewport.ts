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

export function individual(event: TimelineEvent) {
  const { id, title, time, summary, categories, tags, entities, scores } = event;
  const visible: EventSummary = { id, title, time, summary, categories, tags, entities, scores };
  return { kind: "event", event: visible } as const;
}

type Row = Interval & { event: TimelineEvent };

interface DensityBin {
  uncertainCoverage?: boolean;
  remainingCandidates: number;
  first?: Candidate;
  reservedEvents: number;
  end: bigint;
}
interface Candidate {
  uncertainCoverage: boolean;
  index: number;
  eventCount: number;
  end: bigint;
  score: number;
  bin: DensityBin;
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
  const binCount = BigInt(Math.max(1, Math.floor(limit / 2)));
  const width = range.end - range.start;
  const bins: DensityBin[] = [];
  const heap: Candidate[] = [];
  let last = -1n;

  function reserve(c: Candidate) {
    const bin = c.bin;
    if (!bin.first || bin.first.index > c.index) bin.first = c;
    bin.reservedEvents += c.eventCount;
    bin.uncertainCoverage ||= c.uncertainCoverage;
    if (c.end > bin.end) bin.end = c.end;
  }
  function item(c: Candidate): ViewportItem {
    const row = rows[c.index]!;
    if (c.eventCount === 1) return individual(row.event);
    const start = formatInstant(row.start);
    return {
      kind: "group",
      ...(c.uncertainCoverage ? { uncertainCoverage: true as const } : {}),
      start,
      count: c.eventCount,
      range: { start, end: formatInstant(c.end) },
    };
  }
  function offer(c: Candidate) {
    c.bin.remainingCandidates++;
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
    const bin = row.start <= range.start ? 0n : ((row.start - range.start) * binCount) / width;
    if (bin !== last) {
      last = bin;
      bins.push({ remainingCandidates: 0, reservedEvents: 0, end: range.start });
    }
    const c = {
      index: i,
      uncertainCoverage: hasApproximation(row.event.time),
      eventCount: 1,
      end: row.end,
      score: rank(row.event, weights),
      bin: bins[bins.length - 1]!,
    };
    if (!exact(row.event.time.start)) offer(c);
    else if (!pending) pending = c;
    else {
      pending.eventCount++;
      pending.uncertainCoverage ||= c.uncertainCoverage;
      pending.score = Math.max(pending.score, c.score);
      if (c.end > pending.end) pending.end = c.end;
    }
  });
  if (pending) offer(pending);
  if (heap.length < limit) return heap.sort((a, b) => a.index - b.index).map(item);
  let remaining = limit - bins.length;
  const output: { index: number; item: ViewportItem }[] = [];
  for (const c of heap.sort((a, b) => b.score - a.score || a.index - b.index)) {
    if (remaining && c.bin.remainingCandidates > 1) {
      remaining--;
      c.bin.remainingCandidates--;
      output.push({ index: c.index, item: item(c) });
    } else reserve(c);
  }
  for (const { first, reservedEvents, remainingCandidates, end, uncertainCoverage } of bins) {
    const index = first!.index;
    const row = rows[index]!;
    output.push({
      index,
      item:
        remainingCandidates === 1
          ? item(first!)
          : {
              kind: "cluster",
              ...(uncertainCoverage ? { uncertainCoverage: true as const } : {}),
              count: reservedEvents,
              range: {
                start: formatInstant(row.start < range.start ? range.start : row.start),
                end: formatInstant(end > range.end ? range.end : end),
              },
            },
    });
  }
  return output.sort((a, b) => a.index - b.index).map((r) => r.item);
}
