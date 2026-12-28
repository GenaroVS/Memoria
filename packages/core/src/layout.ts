import { elapsedTime } from "./captions.js";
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
  breakMetrics?: { symbol: Size; character: Size };
  badges?: readonly ((Size & { compact?: Size; expanded?: Size }) | undefined)[];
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
function createAxisStrip(
  length: number,
  gap: number,
  badges: readonly { anchor: number; at: number; span: number }[],
) {
  const occupied = badges.map((b) => ({ from: b.at, to: b.at + b.span }));

  function reserveBreak(from: number, to: number, span: number) {
    let low = from,
      high = to;
    for (const badge of badges) {
      if (badge.anchor <= from) low = Math.max(low, badge.at + badge.span + gap);
      else high = Math.min(high, badge.at - gap);
    }
    if (high - low < span) return;
    // Ticks must avoid the full compressed interval, even outside the caption.
    occupied.push({ from, to });
    return (low + high) / 2;
  }

  function reserveTick(from: number, to: number) {
    if (from < 0 || to > length || from >= to) return false;
    if (occupied.some((s) => from < s.to + gap && to > s.from - gap)) return false;
    occupied.push({ from, to });
    return true;
  }

  function grow(index: number, span: number, markers: readonly number[]) {
    const slot = occupied[index]!;
    const center = (slot.from + slot.to) / 2;
    if (span > length || span < slot.to - slot.from) return;
    const from = Math.max(0, Math.min(length - span, center - span / 2));
    const to = from + span;
    if (markers.some((anchor) => anchor + 4 > from && anchor - 4 < to)) return;
    if (occupied.some((s, i) => i !== index && from < s.to + gap && to > s.from - gap)) return;
    occupied[index] = { from, to };
    return from;
  }
  return { reserveBreak, reserveTick, grow };
}
function describeGap(interval: Interval) {
  const dates: [string, string] = [formatInstant(interval.start), formatInstant(interval.end)];
  const boundaries = dates
    .map((d) =>
      d.endsWith("-01-01T00:00:00.000Z")
        ? d.slice(0, -20)
        : d.endsWith("T00:00:00.000Z")
          ? d.slice(0, -14)
          : d,
    )
    .join("–");
  const duration = elapsedTime(interval, dates) + " compressed";
  return { dates, boundaries, duration };
}
export function place(input: PlacementInput) {
  const result = planLayout(input);
  // A displaced badge or a larger card can invalidate a proposed break.
  return result.breaks.length !== result.scale.segments.filter((s) => s.compressed).length
    ? planLayout({ ...input, spacing: "proportional" })
    : result;
}
function planLayout(input: PlacementInput) {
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
  const { symbol, character } = input.breakMetrics ?? {
    symbol: { width: 16, height: 18 },
    character: { width: 7, height: 14 },
  };
  function captionSize(b: ReturnType<typeof describeGap>) {
    return {
      width: Math.ceil(character.width * Math.max(b.boundaries.length, b.duration.length)),
      height: 2 * character.height,
    };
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
    const minimumBreak = along(symbol) + 2 * gap;
    let occupied = focus.start;
    for (const r of rows) {
      if (
        occupied > focus.start &&
        r.start < focus.end &&
        scale.project(r.start) - scale.project(occupied) > Math.max(minimumBreak, length * 0.12)
      )
        gaps.push({ start: occupied, end: r.start });
      if (r.end > occupied) occupied = r.end;
    }
    const breakSize =
      Math.max(along(symbol), ...gaps.map((g) => along(captionSize(describeGap(g))))) +
      2 * badgeSpan +
      Math.max(3 * gap, along(f.compact) + 2 * gap);
    if (
      gaps.length &&
      gaps.length * breakSize <= length / 2 &&
      gaps.every((g) => scale.project(g.end) - scale.project(g.start) > breakSize)
    ) {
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
  // Keep counted badges in chronological order inside the axis strip.
  const badges = marks
    .filter((m) => m.item.kind !== "event")
    .map((m) => {
      const size = input.badges?.[m.index] ?? { width: 30, height: 26 };
      return {
        index: m.index,
        anchor: m.anchor,
        span: Math.min(length, along(size)),
        at: 0,
        detail: "minimal" as "minimal" | "compact" | "expanded",
      };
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
  const strip = createAxisStrip(length, gap, badges);
  const breaks = scale.segments
    .filter((s) => s.compressed)
    .flatMap((s) => {
      const text = describeGap(s);
      const caption = captionSize(text);
      const span = Math.max(along(symbol), along(caption));
      if (across(symbol) > f.strip) return [];
      const center = strip.reserveBreak(s.from, s.to, span);
      if (center === undefined) return [];
      const box = (size: Size, cross: number) => {
        const x = vertical ? cross : center - size.width / 2;
        const y = vertical ? center - size.height / 2 : cross;
        return { ...size, x, y };
      };
      const marker = box(symbol, f.axis - across(symbol) / 2);
      for (const side of f.sides) {
        const note = box(
          caption,
          f.axis + side * (across(symbol) / 2 + gap) - (side < 0 ? across(caption) : 0),
        );
        if (
          note.x < 0 ||
          note.y < 0 ||
          note.x + note.width > f.width ||
          note.y + note.height > f.height
        )
          continue;
        if (
          labels.some(
            (l) =>
              l.x < note.x + note.width + gap &&
              l.x + l.width + gap > note.x &&
              l.y < note.y + note.height + gap &&
              l.y + l.height + gap > note.y,
          )
        )
          continue;
        return [{ ...s, ...text, marker, note }];
      }
      return [];
    });
  const ticks = (input.ticks ?? [])
    .map((t) => ({ ...t, at: scale.project(extent(t.date).start) - along(t) / 2 }))
    .sort((a, b) => a.at - b.at)
    .filter((t) => across(t) <= f.strip / 2 && strip.reserveTick(t.at, t.at + along(t)));
  const markers = marks.filter((m) => m.event).map((m) => m.anchor);
  // Keep the minimum plan (including ticks and breaks) intact. Give each
  // badge a chance at compact wording before spending space on dates.
  for (const level of ["compact", "expanded"] as const) {
    badges.forEach((badge, i) => {
      const size = input.badges?.[badge.index]?.[level];
      if (!size || across(size) > f.strip) return;
      const span = along(size);
      const at = strip.grow(i, span, markers);
      if (at === undefined) return;
      badge.at = at;
      badge.span = span;
      badge.detail = level;
    });
  }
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
