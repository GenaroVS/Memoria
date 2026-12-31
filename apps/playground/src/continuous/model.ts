import {
  createMemoryProvider,
  createScale,
  normalizeEventTime,
  normalizeRange,
  createTimelineCamera,
  type TimelineCamera,
  type DisclosureProvider,
  type DisclosurePage,
  type TimelineEvent,
} from "@memoria/core";
import { observations, station } from "./observations";

export const bounds = { start: "1836", end: "2028" };
export const overview = createScale(bounds, 1);
export const initial = { start: "1876", end: "1958" };
const gutter = 12;
const compact = 56;
const expanded = 96;
export const gapHeight = 168;

// Fixture policy. Minimum time separation and camera magnification are independent.
const steps = [
  [100, 1],
  [65, 4.5],
  [32, 5.5],
  [16, 7],
  [9, 10],
  [5, 18],
  [3, 32],
  [0, 85],
] as const;
export const disclosure = createMemoryProvider({
  ...station,
  bounds,
  events: observations,
}).prepareDisclosure({
  version: "station-v1",
  separations: steps.map(([years]) => BigInt(years) * 365n * 86400000n),
});
const instants = [...new Set(observations.map((e) => normalizeEventTime(e.time).start))];
export const ticks = instants.map((t) => overview.project(t));
const domain = normalizeRange(bounds);
const anchors = [domain.start, ...instants, domain.end];

const levels = steps.map(([, rate], level) => {
  const entries = disclosure.items(level).map((item) => {
    const { start, end } =
      item.kind === "event" ? normalizeEventTime(item.event.time) : normalizeRange(item.range);
    return { item, level, start, end: end - 1n };
  });
  // Reserve space between cards, distributing it over the original point intervals.
  // Only consecutive source readings establish verified gaps, even inside clusters.
  const positions = [domain.start, ...entries.map((e) => e.start), domain.end];
  let span = 0;
  const gaps = anchors.slice(1).map((end, i) => {
    const start = anchors[i]!;
    if (start === positions[span + 1]) span++;
    const margin = span === 0 || span === positions.length - 2;
    const minimumPixels =
      ((margin ? compact / 2 : compact + gutter) * Number(end - start)) /
      Number(positions[span + 1]! - positions[span]!);
    return { start, end, minimumPixels };
  });
  const navigation = createTimelineCamera(bounds, gaps, gapHeight);
  return { entries, navigation, width: rate * (+bounds.end - +bounds.start) };
});

export const lastLevel = levels.length - 1;
function open(level: number, size: number) {
  const { navigation, width } = levels[level]!;
  return navigation.atWidth(width, size);
}

export function fit(range: typeof bounds, size: number) {
  const { start, end } = normalizeRange(range);
  for (let level = lastLevel; level > 0; level--) {
    const camera = open(level, size);
    const span = camera.project(end) - camera.project(start);
    if (span <= size) return { level, camera: camera.scrollTo(start, (size - span) / 2) };
  }
  return { level: 0, camera: levels[0]!.navigation.fit(bounds, size) };
}

export function restore(hash: string, size: number) {
  const match = /^v1-(\d+)-(.+)$/.exec(hash);
  if (match) {
    const level = Number(match[1]);
    const camera = levels[level]?.navigation.restore(match[2]!, size);
    if (camera) return { level, camera };
  }
  // Earlier playground links used the same verified gaps without card spacing.
  if (hash && !match) {
    const gaps = anchors.slice(1).map((end, i) => ({ start: anchors[i]!, end }));
    const old = createTimelineCamera(bounds, gaps, gapHeight).restore(hash, size);
    if (old) {
      const { level, camera } = fit(old.visibleRange(), size);
      return { level, camera: camera.scrollTo(old.invert(size / 2), size / 2) };
    }
  }
  return fit(initial, size);
}

export function zoom(level: number, camera: TimelineCamera, delta: number, x: number) {
  const next = Math.min(lastLevel, Math.max(0, level + delta));
  if (next === level) return { level, camera };
  const target = next === 0 ? fit(bounds, camera.size).camera : open(next, camera.size);
  return { level: next, camera: target.scrollTo(camera.invert(x), x) };
}

export function prepare(level: number, scale: TimelineCamera["scale"]) {
  const length = Math.ceil(scale.size);
  const gaps = scale.breaks.map((g) => ({
    ...g,
    center: (scale.project(g.start) + scale.project(g.end)) / 2,
  }));
  const entries = levels[level]!.entries;
  const positions = entries.map((e) => scale.project(e.start));
  const cards = entries.map((entry, i) => {
    const at = positions[i]!;
    const clearance = Math.min(at - (positions[i - 1] ?? 0), (positions[i + 1] ?? length) - at);
    const size = entry.item.kind === "event" && clearance >= expanded + gutter ? expanded : compact;
    return { ...entry, at, top: at - size / 2, size, expanded: size === expanded };
  });
  return { length, gaps, cards };
}

export function requestMembers(
  provider: Pick<DisclosureProvider, "getMembers">,
  query: Parameters<DisclosureProvider["getMembers"]>[0],
  receive: (page: DisclosurePage<TimelineEvent>) => void,
) {
  const controller = new AbortController();
  provider.getMembers(query, controller.signal).then((result) => {
    if (!controller.signal.aborted && result.ok) receive(result.value);
  });
  return () => controller.abort();
}
