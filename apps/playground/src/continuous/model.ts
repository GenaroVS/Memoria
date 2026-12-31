import {
  createScale,
  normalizeEventTime,
  normalizeRange,
  createTimelineCamera,
  type TimelineCamera,
  type TimelineEvent,
} from "@memoria/core";
import { observations } from "./observations";

export const bounds = { start: "1836", end: "2028" };
export const overview = createScale(bounds, 1);
export const initial = { start: "1876", end: "1958" };
const gutter = 12;
const compact = 56;
const expanded = 96;
export const gapHeight = 168;

interface Reading {
  instant: bigint;
  members: TimelineEvent[];
}
const readings: Reading[] = [];
for (const event of observations) {
  const instant = normalizeEventTime(event.time).start;
  const last = readings.at(-1);
  if (last?.instant === instant) last.members.push(event);
  else readings.push({ instant, members: [event] });
}

export const ticks = readings.map(({ instant }) => overview.project(instant));

// Only the complete point log proves that every interval between readings is empty.
const domain = normalizeRange(bounds);
const anchors = [domain.start, ...readings.map((r) => r.instant), domain.end];
const intervals = anchors.slice(1).map((end, i) => ({ start: anchors[i]!, end }));
export const navigation = createTimelineCamera(bounds, intervals, gapHeight);

export function prepare(scale: TimelineCamera["scale"]) {
  const length = Math.ceil(scale.size);
  const gaps = scale.breaks.map((g) => ({
    ...g,
    center: (scale.project(g.start) + scale.project(g.end)) / 2,
  }));
  const stacks: { at: number; readings: Reading[] }[] = [];
  for (const reading of readings) {
    const at = Math.max(
      compact / 2,
      Math.min(length - compact / 2, scale.project(reading.instant)),
    );
    const last = stacks.at(-1);
    if (last && at - last.at < compact + gutter) last.readings.push(reading);
    else stacks.push({ at, readings: [reading] });
  }
  const cards = stacks.map(({ at, readings }, i) => {
    const members = readings.flatMap((r) => r.members);
    const clearance = Math.min(at - (stacks[i - 1]?.at ?? 0), (stacks[i + 1]?.at ?? length) - at);
    const size = members.length === 1 && clearance >= expanded + gutter ? expanded : compact;
    return {
      at,
      top: Math.max(0, Math.min(length - size, at - size / 2)),
      size,
      expanded: size === expanded,
      start: readings[0]!.instant,
      end: readings.at(-1)!.instant,
      members,
    };
  });
  return { length, gaps, cards };
}
