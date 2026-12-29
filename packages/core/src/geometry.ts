import { normalizeRange, type Interval } from "./temporal.js";
import type { TimeRange } from "./time.js";

export interface Size {
  width: number;
  height: number;
}
export interface FrameInput extends Size {
  compact: Size;
  orientation?: "vertical" | "horizontal" | "auto";
  verticalPlacement?: "both" | "left" | "right";
  gap?: number;
  gutter?: number;
  cap?: number;
  breakpoint?: number;
}
export function measure(input: FrameInput) {
  const {
    width,
    height,
    compact,
    orientation = "auto",
    verticalPlacement = "both",
    gutter = 72,
    breakpoint = 720,
    cap = 128,
  } = input;
  if (!(width > 0 && height > 0 && Number.isFinite(width + height))) return null;
  const vertical = orientation === "vertical" || (orientation === "auto" && width < breakpoint);
  const gap = Math.max(0, input.gap ?? 12);
  const length = vertical ? height : width,
    cross = vertical ? width : height;
  const strip = Math.min(cross, gutter);
  const both =
    (!vertical || verticalPlacement === "both") &&
    cross - strip >= 2 * (vertical ? compact.width : compact.height);
  const sides = both ? [-1, 1] : [vertical && verticalPlacement === "left" ? -1 : 1];
  const lane = (cross - strip) / sides.length;
  const axis = both ? cross / 2 : sides[0] === 1 ? strip / 2 : cross - strip / 2;
  const slots = Math.floor(
    (length + gap) / Math.max(1, (vertical ? compact.height : compact.width) + gap),
  );
  return {
    width,
    height,
    compact,
    vertical,
    gap,
    length,
    axis,
    strip,
    lane,
    sides,
    maxItems: Math.max(1, Math.min(Math.floor(cap), slots * sides.length)),
  };
}
export type Frame = NonNullable<ReturnType<typeof measure>>;
export function createScale(
  range: TimeRange,
  length: number,
  breaks: Interval[] = [],
  breakSize = 44,
) {
  const { start, end } = normalizeRange(range);
  const duration = end - start;
  const removed = breaks.reduce((n, b) => n + b.end - b.start, 0n);
  const gapPixels = Math.min(breakSize, length / (2 * Math.max(1, breaks.length)));
  const available = length - gapPixels * breaks.length;
  let time = start,
    pixel = 0;
  const segments: { start: bigint; end: bigint; from: number; to: number; compressed: boolean }[] =
    [];
  function add(until: bigint, to: number, compressed: boolean) {
    segments.push({ start: time, end: until, from: pixel, to, compressed });
    time = until;
    pixel = to;
  }
  for (const b of breaks) {
    add(b.start, pixel + (available * Number(b.start - time)) / Number(duration - removed), false);
    add(b.end, pixel + gapPixels, true);
  }
  add(end, length, false);
  return {
    segments,
    project(t: bigint) {
      if (t <= start) return 0;
      if (t >= end) return length;
      const s = segments.find((s) => t <= s.end)!;
      return s.from + ((s.to - s.from) * Number(t - s.start)) / Number(s.end - s.start);
    },
    invert(x: number) {
      if (x <= 0) return start;
      if (x >= length) return end;
      const s = segments.find((s) => x <= s.to)!;
      if (x === s.to) return s.end;
      const fraction = (x - s.from) / (s.to - s.from);
      const units = 1n << 53n;
      return (
        s.start +
        ((s.end - s.start) * BigInt(Math.round(fraction * Number(units))) + units / 2n) / units
      );
    },
  };
}
