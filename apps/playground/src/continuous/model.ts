import {
  createScale,
  normalizeEventTime,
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
export const gapHeight = 204;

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

// This complete, ordered point fixture has a single hiatus. Never infer empty
// coverage from a paged provider response.
export const hiatus = readings
  .slice(1)
  .map((r, i) => ({ start: readings[i]!.instant, end: r.instant }))
  .reduce((a, b) => (a.end - a.start > b.end - b.start ? a : b));

export const navigation = createTimelineCamera(bounds, [hiatus], gapHeight);

export function prepare(scale: TimelineCamera["scale"]) {
  const length = Math.ceil(scale.size);
  const segment = scale.breaks[0];
  const gap = segment && {
    ...segment,
    center: (scale.project(segment.start) + scale.project(segment.end)) / 2,
  };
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
  return { length, gap, cards };
}
