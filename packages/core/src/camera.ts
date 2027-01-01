import { formatInstant, normalizeRange, type Interval } from "./temporal.js";
import type { TimeRange } from "./time.js";

const min = (a: bigint, b: bigint) => (a < b ? a : b);
const max = (a: bigint, b: bigint) => (a > b ? a : b);
const clamp = (value: bigint, limit: bigint) => max(0n, min(value, limit));

/** Gaps must be complete, verified empty intervals in chronological order. */
export function createTimelineCamera(
  bounds: TimeRange,
  gaps: readonly (Interval & { readonly minimumPixels?: number })[] = [],
  gapPixels = 204,
) {
  const domain = normalizeRange(bounds);
  const duration = domain.end - domain.start;
  // One rate increment changes the entire history by 1/1024 px. Subtract
  // coordinates before converting to Number so distant dates retain local precision.
  const unit = duration * 1024n;
  const pixels = (x: bigint) => Number(x) / Number(unit);
  function units(x: number) {
    if (!Number.isFinite(x)) throw new RangeError("Expected a finite pixel coordinate");
    const whole = Math.trunc(x);
    return BigInt(whole) * unit + BigInt(Math.round((x - whole) * Number(unit)));
  }
  const cap = units(gapPixels);
  if (cap <= 0n) throw new RangeError("Invalid gap size");
  let previous = domain.start;
  const floors = gaps.map(({ minimumPixels = 0 }) => units(minimumPixels));
  if (floors.some((width) => width < 0n || width > cap))
    throw new RangeError("Invalid minimum spacing");
  const verified = gaps.map(({ start, end }) => {
    if (start < previous || end <= start || end > domain.end)
      throw new RangeError("Invalid gap coverage");
    previous = end;
    return Object.freeze({ start, end });
  });
  // Complete point timelines can run out of detail. Once even the shortest
  // interval reaches the cap, a higher rate cannot reveal anything else.
  const covered = verified.reduce((n, g) => n + g.end - g.start, 0n);
  const saturation =
    covered === duration
      ? verified.reduce((limit, g) => max(limit, cap / (g.end - g.start) + 1n), 0n)
      : undefined;
  function scaleAt(rate: bigint, adaptive: boolean) {
    if (saturation !== undefined) {
      rate = min(rate, saturation);
      adaptive = true;
    }
    if (rate <= 0n) throw new RangeError("Invalid camera scale");
    const breaks = Object.freeze(
      adaptive ? verified.filter((g) => (g.end - g.start) * rate > cap) : [],
    );
    let removed = 0n;
    const segments = verified.flatMap(({ start, end }, i) => {
      const natural = (end - start) * rate;
      const width = max(floors[i]!, adaptive ? min(cap, natural) : natural);
      if (width === natural) return [];
      const from = (start - domain.start) * rate - removed;
      removed += natural - width;
      return [{ start, end, from, to: from + width, width }];
    });
    const length = duration * rate - removed;
    function position(t: bigint) {
      let time = domain.start,
        x = 0n;
      for (const s of segments) {
        if (t < s.start) break;
        if (t <= s.end) return s.from + ((t - s.start) * s.width) / (s.end - s.start);
        time = s.end;
        x = s.to;
      }
      return clamp(x + (t - time) * rate, length);
    }
    function instant(x: bigint) {
      x = clamp(x, length);
      let time = domain.start,
        from = 0n;
      for (const s of segments) {
        if (x < s.from) break;
        if (x <= s.to) return s.start + ((x - s.from) * (s.end - s.start) + s.width / 2n) / s.width;
        time = s.end;
        from = s.to;
      }
      return time + (x - from + rate / 2n) / rate;
    }
    return {
      rate,
      saturated: rate === saturation,
      adaptive,
      breaks,
      length,
      position,
      instant,
      project: (t: bigint) => pixels(position(t)),
      size: pixels(length),
    };
  }

  function view(scale: ReturnType<typeof scaleAt>, size: number, origin: bigint): TimelineCamera {
    const width = units(size);
    if (width <= 0n) throw new RangeError("Invalid viewport size");
    const left = clamp(origin, scale.length - width);
    const center = left + min(width, scale.length) / 2n;
    const invert = (x: number) => scale.instant(left + units(x));
    return {
      scale,
      size,
      offset: pixels(left),
      invert,
      visibleRange() {
        const start = min(invert(0), domain.end - 1n);
        return { start: formatInstant(start), end: formatInstant(max(start + 1n, invert(size))) };
      },
      project: (t) => pixels(scale.position(t) - left),
      scrollBy: (delta) => view(scale, size, left + units(delta)),
      scrollTo: (t, x = 0) => view(scale, size, scale.position(t) - units(x)),
      resize: (next) => view(scale, next, center - units(next) / 2n),
      zoomAt(x, factor) {
        if (!(factor > 0 && Number.isFinite(factor)) || x < 0 || x > size)
          throw new RangeError("Invalid zoom");
        const rate = max(
          1n,
          Number.isInteger(factor)
            ? scale.rate * BigInt(factor)
            : Number.isInteger(1 / factor)
              ? scale.rate / BigInt(1 / factor)
              : BigInt(Math.round(Number(scale.rate) * factor)),
        );
        const next = scaleAt(rate, scale.adaptive);
        if (next.rate === scale.rate) return view(scale, size, left);
        return view(next, size, next.position(invert(x)) - units(x));
      },
      snapshot: () => [scale.rate, center, scale.adaptive ? 1 : 0].join("."),
    };
  }

  function fit(range: TimeRange, size: number, inset = 0) {
    const { start, end } = normalizeRange(range);
    const available = units(size - 2 * inset);
    if (start < domain.start || end > domain.end || inset < 0 || available <= 0n)
      throw new RangeError("Invalid brush");
    const active = verified.reduce(
      (span, g) => span - max(0n, min(end, g.end) - max(start, g.start)),
      end - start,
    );
    const adaptive = active > 0n || saturation !== undefined;
    // Start at the proportional rate. For a complete log, stop searching
    // once every interval in the selection has reached its spacing cap.
    let low = available / (end - start);
    let high =
      saturation === undefined
        ? active > 0n
          ? available / active
          : low
        : verified.reduce(
            (limit, g) =>
              g.start < end && g.end > start ? max(limit, cap / (g.end - g.start) + 1n) : limit,
            low,
          );
    if (floors.some((width) => width > 0n)) low = 1n;
    while (low < high) {
      const mid = (low + high + 1n) / 2n;
      const candidate = scaleAt(mid, adaptive);
      if (candidate.position(end) - candidate.position(start) <= available) low = mid;
      else high = mid - 1n;
    }
    const scale = scaleAt(low, adaptive);
    if (scale.position(end) - scale.position(start) > available)
      throw new RangeError("Minimum spacing exceeds brush");
    const padding =
      saturation === undefined
        ? units(inset)
        : (units(size) - (scale.position(end) - scale.position(start))) / 2n;
    return view(scale, size, scale.position(start) - padding);
  }
  function restore(token: string, size: number) {
    const parts = /^([1-9]\d{0,99})\.(\d{1,199})\.([01])$/.exec(token);
    if (!parts) return;
    const scale = scaleAt(BigInt(parts[1]!), parts[3] === "1");
    const center = BigInt(parts[2]!);
    if (center > scale.length) return;
    return view(scale, size, center - units(size) / 2n);
  }
  /** Project at a specified uncompressed domain width, then apply spacing and gap caps. */
  function atWidth(width: number, size: number) {
    return view(scaleAt(units(width) / duration, true), size, 0n);
  }
  return { fit, restore, atWidth };
}

export interface TimelineCamera {
  readonly size: number;
  readonly offset: number;
  readonly scale: {
    readonly size: number;
    readonly saturated: boolean;
    readonly breaks: readonly Interval[];
    project(instant: bigint): number;
  };
  project(instant: bigint): number;
  invert(pixel: number): bigint;
  scrollBy(delta: number): TimelineCamera;
  scrollTo(instant: bigint, pixel?: number): TimelineCamera;
  resize(size: number): TimelineCamera;
  zoomAt(pixel: number, factor: number): TimelineCamera;
  visibleRange(): TimeRange;
  snapshot(): string;
}
