import {
  hasApproximation,
  normalizeRange,
  normalizeEventTime,
  extent,
  formatInstant,
  type Interval,
} from "./temporal.js";
import type { EventDate, TimeRange } from "./time.js";
import type { ViewportItem } from "./provider.js";
import type { RankingWeights } from "./scores.js";
import { rank } from "./viewport.js";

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
export interface PlacementInput {
  frame: Frame;
  range: TimeRange;
  items: readonly ViewportItem[];
  sizes?: readonly { compact: Size; expanded?: Size }[];
  badges?: readonly (Size | undefined)[];
  ticks?: readonly (Size & { date: string })[];
  spacing?: "adaptive" | "proportional";
  complete?: boolean;
  weights?: RankingWeights;
  previous?: readonly string[];
  expand?: boolean;
}
type Choice = { index: number; side: number; at: number; size: Size };
type Plan = { ends: number[]; choices: Choice[]; score: number; prior: number; order: bigint };
function compare(a: Plan, b: Plan) {
  return (
    b.choices.length - a.choices.length ||
    b.score - a.score ||
    b.prior - a.prior ||
    (a.order > b.order ? -1 : a.order < b.order ? 1 : 0)
  );
}
// Keep only plans that improve the objective or leave more room on a lane.
function frontier(plans: Plan[]) {
  plans.sort(compare);
  // Prefix minima over first-lane coordinates answer two-lane dominance
  // queries in logarithmic time. Plans are already in preference order.
  const coordinates = [...new Set(plans.map((p) => p.ends[0]!))].sort((a, b) => a - b);
  const ranks = new Map(coordinates.map((x, i) => [x, i + 1]));
  const best = new Float64Array(coordinates.length + 1).fill(Infinity);
  const result: Plan[] = [];
  for (const p of plans) {
    const rank = ranks.get(p.ends[0]!)!;
    const second = p.ends[1] ?? 0;
    let minimum = Infinity;
    for (let j = rank; j > 0; j -= j & -j) minimum = Math.min(minimum, best[j]!);
    if (minimum <= second) continue;
    result.push(p);
    for (let j = rank; j < best.length; j += j & -j) best[j] = Math.min(best[j]!, second);
  }
  return result;
}
export function place(input: PlacementInput) {
  const { frame: f, range, items, sizes } = input;
  const { length, gap, vertical } = f;
  const along = (s: Size) => (vertical ? s.height : s.width);
  const across = (s: Size) => (vertical ? s.width : s.height);
  const focus = normalizeRange(range);
  const rows = items
    .map((item, index) => {
      const event = item.kind === "event" ? item.event : undefined;
      const time =
        item.kind === "event" ? normalizeEventTime(item.event.time) : normalizeRange(item.range);
      const duration = event?.time.end !== undefined;
      const uncertain =
        event && typeof event.time.start === "object" && event.time.start.earliest !== undefined;
      return {
        item,
        index,
        event,
        ...time,
        duration,
        uncertain,
        score: event ? rank(event, input.weights ?? {}) : 0,
      };
    })
    .filter((r) => r.start < focus.end && r.end > focus.start)
    .sort((a, b) =>
      a.start === b.start
        ? (a.event?.id ?? "") < (b.event?.id ?? "")
          ? -1
          : (a.event?.id ?? "") > (b.event?.id ?? "")
            ? 1
            : a.index - b.index
        : a.start < b.start
          ? -1
          : 1,
    );
  const candidates = rows.filter(
    (r) => r.event && !(r.duration && r.start <= focus.start && r.end >= focus.end),
  );
  function pack(
    scale: ReturnType<typeof createScale>,
    locked?: Set<number>,
    expanded = new Set<number>(),
  ) {
    let plans: Plan[] = [
      { ends: f.sides.map(() => 0), choices: [], score: 0, prior: 0, order: 0n },
    ];
    for (const [i, r] of candidates.entries()) {
      if (locked && !locked.has(r.index)) continue;
      const size = expanded.has(r.index)
        ? sizes![r.index]!.expanded!
        : (sizes?.[r.index]?.compact ?? f.compact);
      const span = along(size),
        anchor = scale.project(r.start);
      const next: Plan[] = locked ? [] : [...plans];
      if (across(size) <= f.lane && span > 0)
        for (const p of plans)
          for (let k = 0; k < f.sides.length; k++) {
            const lane = (k + i) % f.sides.length;
            // A leader may displace a card by at most one card length from its center.
            const at = Math.max(p.ends[lane]!, anchor - 1.5 * span);
            if (at + span > length || at > anchor + span / 2) continue;
            const ends = p.ends.slice();
            ends[lane] = at + span + gap;
            next.push({
              ends,
              choices: [...p.choices, { index: r.index, side: f.sides[lane]!, at, size }],
              score: p.score + r.score,
              prior: p.prior + Number(input.previous?.includes(r.event!.id) ?? false),
              order: p.order | (1n << BigInt(candidates.length - i)),
            });
          }
      plans = frontier(next);
      if (!plans.length) return;
    }
    return plans[0];
  }
  let scale = createScale(range, length);
  let plan = pack(scale)!;
  const approximate = rows.some(({ item }) =>
    item.kind === "event" ? hasApproximation(item.event.time) : item.uncertainCoverage,
  );
  if (
    !approximate &&
    input.spacing !== "proportional" &&
    input.complete === true &&
    plan.choices.length < candidates.length
  ) {
    const gaps: Interval[] = [];
    // Reserve the date caption plus clearance for adjacent counted anchors.
    const badgeSpan = Math.max(
      0,
      ...rows
        .filter((r) => !r.event)
        .map((r) => along(input.badges?.[r.index] ?? { width: 30, height: 26 })),
    );
    const breakSize = (vertical ? 44 : 72) + badgeSpan + 2 * gap;
    let occupied = focus.start;
    for (const r of rows) {
      if (
        occupied > focus.start &&
        r.start < focus.end &&
        scale.project(r.start) - scale.project(occupied) > Math.max(breakSize, length * 0.12)
      )
        gaps.push({ start: occupied, end: r.start });
      if (r.end > occupied) occupied = r.end;
    }
    if (gaps.length && gaps.length * breakSize <= length / 2) {
      const adaptive = createScale(range, length, gaps, breakSize);
      const alternative = pack(adaptive)!;
      if (
        adaptive.segments.every((s) => s.to > s.from) &&
        alternative.choices.length > plan.choices.length
      ) {
        scale = adaptive;
        plan = alternative;
      }
    }
  }
  const locked = new Set(plan.choices.map((c) => c.index)),
    expanded = new Set<number>();
  if (input.expand !== false)
    for (const r of [...candidates].sort((a, b) => b.score - a.score)) {
      if (
        !locked.has(r.index) ||
        !sizes?.[r.index]?.expanded ||
        !(r.event?.summary || r.event?.categories?.length)
      )
        continue;
      expanded.add(r.index);
      const attempt = pack(scale, locked, expanded);
      if (attempt) plan = attempt;
      else expanded.delete(r.index);
    }
  const slots: (bigint | undefined)[] = [undefined, undefined];
  function uncertainty(date?: EventDate, exclusiveEnd = false) {
    if (typeof date !== "object" || date.earliest === undefined) return;
    const interval = extent(date, exclusiveEnd);
    if (interval.start >= focus.end || interval.end <= focus.start) return;
    return { from: scale.project(interval.start), to: scale.project(interval.end) };
  }
  const marks = rows.map((r) => {
    const anchor = scale.project(r.start),
      end = scale.project(r.end);
    const slot = r.duration ? slots.findIndex((v) => v === undefined || v <= r.start) : -1;
    if (slot >= 0) slots[slot] = r.end;
    return {
      ...r,
      anchor,
      until: end,
      startUncertainty: uncertainty(r.event?.time.start),
      endUncertainty: uncertainty(r.event?.time.end, true),
      slot,
      before: r.start < focus.start,
      after: r.end > focus.end,
    };
  });
  const byIndex = new Map(marks.map((m) => [m.index, m]));
  const limits = new Map<number, number>();
  const labels = plan.choices
    .slice()
    .reverse()
    .map((c) => {
      const m = byIndex.get(c.index)!;
      const span = along(c.size);
      const at = Math.max(
        c.at,
        Math.min((limits.get(c.side) ?? length) - span, m.anchor - span / 2),
      );
      limits.set(c.side, at - gap);
      const cross = f.axis + (c.side * f.strip) / 2 - (c.side < 0 ? across(c.size) : 0);
      return {
        ...c.size,
        index: c.index,
        id: m.event!.id,
        anchor: m.anchor,
        center: at + span / 2,
        side: c.side,
        x: vertical ? cross : at,
        y: vertical ? at : cross,
        detail: expanded.has(c.index) ? ("expanded" as const) : ("compact" as const),
      };
    })
    .reverse();
  const breaks = scale.segments
    .filter((s) => s.compressed)
    .map((s) => ({ ...s, dates: [formatInstant(s.start), formatInstant(s.end)] }));
  // Keep counted badges in chronological order inside the axis strip.
  const badges = marks
    .filter((m) => m.item.kind !== "event")
    .map((m) => {
      const size = input.badges?.[m.index] ?? { width: 30, height: 26 };
      return { index: m.index, anchor: m.anchor, span: Math.min(length, along(size)), at: 0 };
    });
  // Two label lanes still share one strip. Ask the provider to aggregate
  // again when the measured badges cannot fit, keeping all counts intact.
  const required = badges.reduce((sum, b) => sum + b.span + gap, -gap);
  const retryMaxItems =
    required > length
      ? Math.max(1, Math.floor((length + gap) / (Math.max(...badges.map((b) => b.span)) + gap)))
      : undefined;
  if (retryMaxItems) badges.length = 0;
  let next = length;
  for (const b of badges.slice().reverse()) {
    b.at = Math.min(next - b.span, b.anchor - b.span / 2);
    next = b.at - gap;
  }
  let cursor = 0;
  for (const b of badges) {
    b.at = Math.min(length - b.span, Math.max(cursor, b.at));
    cursor = b.at + b.span + gap;
  }
  let last = -gap;
  const ticks = (input.ticks ?? [])
    .map((t) => ({ ...t, at: scale.project(extent(t.date).start) - along(t) / 2 }))
    .sort((a, b) => a.at - b.at)
    .filter((t) => {
      const end = t.at + along(t);
      if (
        badges.some((b) => t.at < b.at + b.span + gap && end > b.at - gap) ||
        t.at < last + gap ||
        end > length ||
        across(t) > f.strip / 2 ||
        breaks.some((b) => t.at < b.to + gap && end > b.from - gap)
      )
        return false;
      last = end;
      return true;
    });
  const excess = marks.filter((m) => m.duration && m.slot < 0);
  const edges = [...new Set(excess.flatMap((m) => [m.anchor, m.until]))].sort((a, b) => a - b);
  const overflow = edges.slice(1).flatMap((to, i) => {
    const from = edges[i]!;
    const indices = excess.filter((m) => m.anchor < to && m.until > from).map((m) => m.index);
    return indices.length ? [{ from, to, count: indices.length, indices }] : [];
  });
  return {
    scale,
    marks,
    badges,
    retryMaxItems,
    labels,
    ticks,
    breaks,
    overflow,
    suppressed: candidates.length - labels.length,
  };
}
