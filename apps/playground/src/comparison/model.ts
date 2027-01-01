import {
  createMemoryProvider,
  formatInstant,
  normalizeEventTime,
  normalizeRange,
  type PreparedDisclosure,
} from "@memoria/core";
import { generate, type Distribution } from "../../../verification/src/generate";
import { strategies } from "./strategies";

export const descriptions: Record<Distribution, string> = {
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
export function prepareRow(distribution: Distribution, { seed, events, years }: Settings) {
  const dataset = generate({
    distribution,
    seed,
    events,
    start: String(2030 - years),
    end: "2030",
    categories: 8,
    durations: 0.2,
    uncertainty: 0.1,
    scored: 0.8,
  });
  const provider = createMemoryProvider(dataset);
  const bounds = normalizeRange(provider.snapshot.bounds);
  const streams = strategies.map(({ policy }) => provider.prepareDisclosure(policy));
  const histogram = Array<number>(96).fill(0);
  for (const event of dataset.events) {
    if (streams[0]!.minimumLevel(event.id) === undefined) continue;
    const start = normalizeEventTime(event.time).start;
    const index = Number(((start - bounds.start) * 96n) / (bounds.end - bounds.start));
    histogram[index] = histogram[index]! + 1;
  }
  return { streams, bounds, histogram, count: histogram.reduce((sum, n) => sum + n, 0) };
}
export type RowData = ReturnType<typeof prepareRow>;
export function date(t: bigint) {
  const iso = formatInstant(t);
  if (iso.startsWith("-")) {
    const years = 1 - Number(iso.split("T")[0]!.slice(0, -6));
    return years.toLocaleString("en-US") + " BCE";
  }
  return iso.slice(0, 10);
}

export function layout(stream: PreparedDisclosure, level: number, bounds: RowData["bounds"]) {
  const items = stream.items(level);
  let position = 0,
    previous = bounds.start,
    shown = 0,
    clusters = 0;
  const cards = items.map((item, i) => {
    const { start, end } =
      item.kind === "event" ? normalizeEventTime(item.event.time) : normalizeRange(item.range);
    if (item.kind === "cluster") clusters++;
    else shown += item.kind === "group" ? item.count : 1;
    const relative = (Number(start - previous) * items.length) / Number(bounds.end - bounds.start);
    if (i) position += 76 + Math.min(54, Math.sqrt(relative) * 24);
    previous = start;
    return { item, start, end, position };
  });
  return { cards, shown, clusters, length: position };
}
export type Layout = ReturnType<typeof layout>;
export function lowerBound(cards: Layout["cards"], after: (c: Layout["cards"][number]) => boolean) {
  let lo = 0,
    hi = cards.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (after(cards[mid]!)) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
export function positionAt(view: Layout, t: bigint) {
  const i = lowerBound(view.cards, (c) => c.start >= t);
  if (!i) return 0;
  const b = view.cards[i],
    a = view.cards[i - 1]!;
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
  for (let level = stream.levelCount - 1; level > 0; level--) {
    const view = layout(stream, level, bounds);
    const middle = positionAt(view, focus);
    if (Math.max(middle - positionAt(view, a), positionAt(view, b) - middle) <= height / 2 - 40)
      return { level, focus };
  }
  return { level: 0, focus };
}
