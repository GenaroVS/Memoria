import { stationPolicy } from "./policy";
import {
  createMemoryProvider,
  disclosureSteps,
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

const provider = createMemoryProvider({
  ...station,
  bounds,
  events: observations,
});
export const disclosure = provider.prepareDisclosure({ version: "station-v3" });
const instants = [...new Set(observations.map((e) => normalizeEventTime(e.time).start))];
export const ticks = instants.map((t) => overview.project(t));
const domain = normalizeRange(bounds);
const anchors = [domain.start, ...instants, domain.end];

function geometry(items: ReturnType<typeof disclosure.itemsAt>, threshold: number) {
  const entries = items.map((item) => {
    const { start, end } =
      item.kind === "event" ? normalizeEventTime(item.event.time) : normalizeRange(item.range);
    return { item, threshold, start, end: end - 1n };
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
  return { entries, navigation };
}

// This small complete fixture has one projection per candidate cutoff.
export const lastThreshold = disclosure.candidateCount;
const presets = disclosureSteps(lastThreshold, 2);
const layouts = Array.from({ length: lastThreshold }, (_, i) =>
  geometry(disclosure.itemsAt(i + 1), i + 1),
);
function open(threshold: number, size: number) {
  const { navigation } = layouts[threshold - 1]!;
  if (threshold === 2) return navigation.fit(bounds, size);
  const rate = 4.5 * (85 / 4.5) ** (Math.max(0, threshold - 4) / (lastThreshold - 4));
  return navigation.atWidth(rate * (+bounds.end - +bounds.start), size);
}

export function fit(range: typeof bounds, size: number) {
  const { start, end } = normalizeRange(range);
  for (let threshold = lastThreshold; threshold > 2; threshold--) {
    const camera = open(threshold, size);
    const span = camera.project(end) - camera.project(start);
    if (span <= size) return { threshold, camera: camera.scrollTo(start, (size - span) / 2) };
  }
  return { threshold: 2, camera: open(2, size) };
}

export function restore(hash: string, size: number) {
  const match = /^v3-(\d+)-(.+)$/.exec(hash);
  if (match) {
    const threshold = Number(match[1]);
    const camera = threshold >= 2 && layouts[threshold - 1]?.navigation.restore(match[2]!, size);
    if (camera) return { threshold, camera };
  }
  // A level from an earlier link has no rank equivalent. Recover its focal date.
  const legacy = /^v1-([0-7])-(.+)$/.exec(hash);
  const v2 = /^v2-(\d+)-(.+)$/.exec(hash);
  if (hash && !match) {
    if (v2 && (Number(v2[1]) < 2 || Number(v2[1]) > lastThreshold)) return fit(initial, size);
    const navigation = v2
      ? geometry(
          provider
            .prepareDisclosure({ version: "station-v2", minimumPriorityGap: 0 })
            .itemsAt(Number(v2[1])),
          0,
        ).navigation
      : legacy
        ? geometry(provider.prepareDisclosure(stationPolicy).items(Number(legacy[1])), 0).navigation
        : createTimelineCamera(
            bounds,
            anchors.slice(1).map((end, i) => ({ start: anchors[i]!, end })),
            gapHeight,
          );
    const old = navigation.restore(v2?.[2] ?? legacy?.[2] ?? hash, size);
    if (old) {
      const { threshold, camera } = fit(old.visibleRange(), size);
      return { threshold, camera: camera.scrollTo(old.invert(size / 2), size / 2) };
    }
  }
  return fit(initial, size);
}

export function zoom(threshold: number, camera: TimelineCamera, delta: number, x: number) {
  const next =
    delta > 0 ? presets.find((t) => t > threshold) : presets.findLast((t) => t < threshold);
  if (next === undefined) return { threshold, camera };
  return { threshold: next, camera: open(next, camera.size).scrollTo(camera.invert(x), x) };
}

export function prepare(threshold: number, scale: TimelineCamera["scale"]) {
  const length = Math.ceil(scale.size);
  const gaps = scale.breaks.map((g) => ({
    ...g,
    center: (scale.project(g.start) + scale.project(g.end)) / 2,
  }));
  const entries = layouts[threshold - 1]!.entries;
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
