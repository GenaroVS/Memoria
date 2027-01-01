import {
  createMemoryProvider,
  defaultPriorityGap,
  formatInstant,
  normalizeEventTime,
  normalizeRange,
  type PreparedDisclosure,
} from "@memoria/core";
import {
  fixture,
  type Scenario as Distribution,
} from "../../../verification/src/disclosure-fixtures";
import { strategies } from "./strategies";

export const descriptions: Record<Distribution, string> = {
  shuffled: "Same dates and scores as Chain, with scores randomly reassigned",
  chain: "Equally spaced events with steadily increasing priority",
  equal: "Equally spaced events with identical scores",
  skewed: "One five-star event among one-star neighbors",
  uniform: "Starts spread across the full period",
  bursty: "Eight short bursts separated by quiet periods",
  sparse: "Two outliers around a tightly packed middle",
  simultaneous: "Every record starts at the same instant",
  overlap: "Durations start early and share an end date",
  deep: "Dates across 13.8 billion years",
  unscored: "No importance or other ranking signals",
  dominant: "One category accounts for most records",
  mixed: "Calendar years, precise timestamps and durations",
  malformed: "Every tenth date is invalid and excluded",
};
export interface Settings {
  seed: number;
  events: number;
  years: number;
}
export function prepareDataset(distribution: Distribution, { seed, events, years }: Settings) {
  const dataset = fixture(distribution, events, years, seed);
  const provider = createMemoryProvider(dataset);
  const bounds = normalizeRange(provider.snapshot.bounds);
  const progressive = provider.prepareDisclosure(strategies[0].policy);
  const histogram = Array<number>(96).fill(0);
  for (const event of dataset.events) {
    if (progressive.minimumLevel(event.id) === undefined) continue;
    const start = normalizeEventTime(event.time).start;
    const index = Number(((start - bounds.start) * 96n) / (bounds.end - bounds.start));
    histogram[index] = histogram[index]! + 1;
  }
  return (minimumPriorityGap = defaultPriorityGap) => {
    const policy = strategies[1].policy;
    const prominence = provider.prepareDisclosure({
      ...policy,
      version: policy.version + "-" + minimumPriorityGap,
      minimumPriorityGap,
    });
    return {
      streams: [progressive, prominence],
      bounds,
      histogram,
      count: histogram.reduce((sum, n) => sum + n, 0),
    };
  };
}
export type RowData = ReturnType<ReturnType<typeof prepareDataset>>;
export function date(t: bigint) {
  const iso = formatInstant(t);
  if (iso.startsWith("-")) {
    const years = 1 - Number(iso.split("T")[0]!.slice(0, -6));
    return years.toLocaleString("en-US") + " BCE";
  }
  return iso.slice(0, 10);
}

export function layout(stream: PreparedDisclosure, threshold: number, bounds: RowData["bounds"]) {
  const items = stream.itemsAt(threshold);
  let shown = 0,
    clusters = 0;
  const cards = items.map((item) => {
    const { start, end } =
      item.kind === "event" ? normalizeEventTime(item.event.time) : normalizeRange(item.range);
    if (item.kind === "cluster") clusters++;
    else shown += item.kind === "group" ? item.count : 1;
    return { item, start, end, position: 0 };
  });
  return { cards, shown, clusters, length: place(cards, bounds) };
}

type Anchor = { start: bigint; position: number };
function place(cards: Anchor[], bounds: RowData["bounds"]) {
  let position = 0;
  for (let i = 1; i < cards.length; i++) {
    const relative =
      (Number(cards[i]!.start - cards[i - 1]!.start) * cards.length) /
      Number(bounds.end - bounds.start);
    position += 76 + Math.min(54, Math.sqrt(relative) * 24);
    cards[i]!.position = position;
  }
  return position;
}
export type Layout = ReturnType<typeof layout>;
export function lowerBound(cards: Anchor[], after: (c: Anchor) => boolean) {
  let lo = 0,
    hi = cards.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (after(cards[mid]!)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
export function positionAt({ cards }: { cards: Anchor[] }, t: bigint) {
  const i = lowerBound(cards, (c) => c.start >= t);
  if (!i) return 0;
  const b = cards[i],
    a = cards[i - 1]!;
  if (!b) return a.position;
  return a.position + ((b.position - a.position) * Number(t - a.start)) / Number(b.start - a.start);
}
export function instantAt(view: Layout, y: number) {
  const i = lowerBound(view.cards, (c) => c.position >= y);
  if (!i) return view.cards[0]!.start;
  const b = view.cards[i],
    a = view.cards[i - 1]!;
  if (!b) return a.start;
  return (
    a.start +
    BigInt(Math.round((Number(b.start - a.start) * (y - a.position)) / (b.position - a.position)))
  );
}
export function fit(
  stream: PreparedDisclosure,
  bounds: RowData["bounds"],
  a: bigint,
  b: bigint,
  height: number,
) {
  const focus = (a + b) / 2n;
  // A candidate anchors a card when revealed or when its predecessor is
  // revealed and it starts a hidden run. Avoid building member pages for trials.
  const anchors = stream.candidates.map(({ start, rank }, i) => ({
    start,
    position: 0,
    first: Math.min(rank, stream.candidates[i - 1]?.rank ?? 0),
  }));
  const radius = height / 2 - 40;
  // Every card center inside the brush has to fit. Use the minimum
  // spacing to skip thresholds that cannot fit even with compressed gaps.
  const inside = anchors
    .filter((p) => p.start > a && p.start < b)
    .map((p) => p.first)
    .sort((x, y) => x - y);
  const overflow = inside[Math.floor((2 * radius) / 76) + 1];
  const max = overflow === undefined ? anchors.length : overflow - 1;
  for (let threshold = max; threshold > 0; threshold--) {
    const cards = anchors.filter((p) => p.first <= threshold);
    place(cards, bounds);
    const middle = positionAt({ cards }, focus);
    if (Math.max(middle - positionAt({ cards }, a), positionAt({ cards }, b) - middle) <= radius)
      return { threshold, focus };
  }
  return { threshold: 0, focus };
}

export function stepThreshold(steps: readonly number[], current: number, delta: number) {
  return delta > 0
    ? (steps.find((t) => t > current) ?? current)
    : (steps.findLast((t) => t < current) ?? 0);
}
