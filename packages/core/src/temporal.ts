import * as v from "valibot";
import type { EventTime, TimeRange } from "./time.js";

/** Half-open bounds in milliseconds from 1970-01-01 UTC. */
export interface Interval {
  readonly start: bigint;
  readonly end: bigint;
}

/** Equal starts use stable ID order. Counted badges precede events. */
export function chronological(
  a: { start: bigint; event?: { id: string } },
  b: { start: bigint; event?: { id: string } },
) {
  if (a.start !== b.start) return a.start < b.start ? -1 : 1;
  const left = a.event?.id ?? "",
    right = b.event?.id ?? "";
  return left === right ? 0 : left < right ? -1 : 1;
}

// Gregorian dates repeat every 400 years. Keep whole cycles in bigint and
// use Date only for a cycle near 2000, avoiding its range and year 0–99 quirks.
const dayMs = 86_400_000n;
const cycleMs = 146097n * dayMs;

function midnight(year: bigint, month = 1, day = 1) {
  const offset = year - 2000n;
  const localYear = 2000 + Number(offset % 400n);
  const local = Date.UTC(localYear, month - 1, day);
  if (month < 1 || month > 12 || new Date(local).getUTCDate() !== day)
    throw new RangeError("Invalid calendar date");
  return (offset / 400n) * cycleMs + BigInt(local);
}

function calendar(value: string): Interval {
  const match = /^([+-]\d{6,}|\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) throw new RangeError("Expected an ISO calendar value");
  const year = BigInt(match[1]!);
  const month = Number(match[2] ?? 1);
  const start = midnight(year, month, Number(match[3] ?? 1));
  const end = match[3]
    ? start + dayMs
    : match[2] && month < 12
      ? midnight(year, month + 1)
      : midnight(year + 1n);
  return { start, end };
}

export function normalizeRange(range: TimeRange): Interval {
  const start = parse(range.start).start,
    end = parse(range.end).start;
  if (end <= start) throw new RangeError("Range must end after its start");
  return { start, end };
}

export function intersects(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

function parse(value: string): Interval {
  if (typeof value !== "string" || value.length > 64)
    throw new RangeError("Expected an ISO date or timestamp");
  if (!value.includes("T")) return calendar(value);
  const match =
    /^(.+-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/.exec(
      value,
    );
  if (!match) throw new RangeError("Timestamp needs a date and UTC offset");
  const hour = Number(match[2]),
    minute = Number(match[3]),
    second = Number(match[4] ?? 0);
  const offset = match[6]!;
  const oh = Number(offset.slice(1, 3)),
    om = Number(offset.slice(4));
  if (hour > 23 || minute > 59 || second > 59 || oh > 23 || om > 59)
    throw new RangeError("Invalid time or offset");
  const offsetMinutes = (oh * 60 + om) * (offset.startsWith("-") ? -1 : 1);
  const ms = Number((match[5] ?? "").padEnd(3, "0"));
  const start =
    calendar(match[1]!).start +
    BigInt(((hour * 60 + minute - offsetMinutes) * 60 + second) * 1000 + ms);
  return { start, end: start + 1n };
}

export interface NormalizedTime extends Interval {
  readonly kind: "point" | "duration";
}

export function normalizeEventTime(time: EventTime): NormalizedTime {
  const first = extent(time.start);
  if (time.end === undefined) return { kind: "point", ...first };
  const last = extent(time.end, true);
  const end = last.end;
  if (end <= first.start) throw new RangeError("Duration must end after its start");
  return { kind: "duration", start: first.start, end };
}

const scales = {
  century: 100n,
  millennium: 1000n,
  "million-years": 1000000n,
  "billion-years": 1000000000n,
};
export const dateSchema = v.union([
  v.string(),
  v.strictObject({ earliest: v.string(), latest: v.string() }),
  v.strictObject({
    value: v.string(),
    approximate: v.optional(v.boolean()),
    timeZone: v.optional(v.string()),
    precision: v.optional(v.picklist(["century", "millennium", "million-years", "billion-years"])),
  }),
]);

export function extent(date: unknown, exclusiveEnd = false): Interval {
  if (!v.is(dateSchema, date))
    throw new RangeError("Expected a date, approximate value, or earliest/latest bounds");
  if (typeof date === "object" && "earliest" in date) {
    const start = parse(date.earliest).start;
    const latest = parse(date.latest);
    if (latest.end <= start) throw new RangeError("Reversed date bounds");
    const end = exclusiveEnd && date.latest.includes("T") ? latest.start : latest.end;
    return { start, end };
  }
  const value = typeof date === "string" ? date : date.value;
  if (typeof date === "object" && date.timeZone !== undefined) {
    new Intl.DateTimeFormat("en", { timeZone: date.timeZone });
  }
  const interval = parse(value);
  if (typeof date === "object" && date.precision) {
    if (!/^[+-]?\d+$/.test(value)) throw new RangeError("Coarse precision requires a year");
    const next = BigInt(value) + scales[date.precision];
    return { start: interval.start, end: midnight(next) };
  }
  if (exclusiveEnd && value.includes("T")) return { ...interval, end: interval.start };
  return interval;
}

export function formatInstant(ms: bigint): string {
  const local = new Date(Number(ms % cycleMs));
  const year = BigInt(local.getUTCFullYear()) + (ms / cycleMs) * 400n;
  const prefix =
    year < 0n
      ? "-" + String(-year).padStart(6, "0")
      : year > 9999n
        ? "+" + String(year).padStart(6, "0")
        : String(year).padStart(4, "0");
  return prefix + local.toISOString().slice(4);
}

export function exact(date: EventTime["start"]) {
  return typeof date === "string"
    ? date.includes("T")
    : !!date.value?.includes("T") && !date.approximate && !date.precision;
}

export function hasApproximation(time: EventTime) {
  return [time.start, time.end].some(
    (d) => typeof d === "object" && "approximate" in d && d.approximate,
  );
}

export function formatEventTime(time: EventTime, detail: "compact" | "expanded" = "compact") {
  function format(d: EventTime["start"]) {
    if (typeof d === "string") return d;
    if (d.earliest !== undefined) return "between " + d.earliest + " and " + d.latest;
    return (
      (d.approximate ? "Approx. " : "") +
      d.value +
      (d.precision ? " (" + d.precision.replaceAll("-", " ") + ")" : "")
    );
  }
  const { start, end } = time;
  const boundedStart = typeof start === "object" && start.earliest !== undefined;
  if (end === undefined) {
    if (!boundedStart) return format(start);
    return (
      (detail === "compact" ? "Between " : "Occurred sometime between ") +
      start.earliest +
      " and " +
      start.latest
    );
  }
  const boundedEnd = typeof end === "object" && end.earliest !== undefined;
  if (boundedStart || boundedEnd) {
    const from = boundedStart ? "Started " : "Started at ";
    const to = boundedEnd ? "Ended " : "Ended at ";
    return from + format(start) + " · " + to + format(end);
  }
  if (detail === "compact") return format(start) + " – " + format(end);
  const exclusive = (typeof end === "string" ? end : end.value)?.includes("T");
  return "From " + format(start) + (exclusive ? " until " : " through ") + format(end);
}

/** Sample the midpoint of each time bin, with at most one tick per millisecond. */
export function tickCandidates(range: TimeRange) {
  const { start, end } = normalizeRange(range);
  const span = end - start;
  const count = span < 5n ? span : 5n;
  const dates = Array.from({ length: Number(count) }, (_, i) =>
    formatInstant(start + (BigInt(2 * i + 1) * span) / (2n * count)),
  );
  const spacing = span / count;
  // Use the coarsest useful unit that still distinguishes adjacent ticks.
  const days = dates.map((d) => d.slice(0, -14));
  const distinct = (values: string[]) => new Set(values).size === values.length;
  const years = days.map((day) => day.slice(0, -6));
  const months = days.map((day) => day.slice(0, -3));
  function result<R extends string>(resolution: R, labels: string[]) {
    return { resolution, ticks: dates.map((date, i) => ({ date, text: labels[i]! })) };
  }
  if (spacing >= 365n * dayMs && distinct(years)) return result("year", years);
  if (spacing >= 28n * dayMs && distinct(months)) return result("month", months);
  if (spacing >= dayMs / 2n && distinct(days)) return result("day", days);
  const crossesMidnight = days[0] !== days.at(-1);
  const clocks = dates.map((d) => d.slice(-13, -1));
  const labels = (length: number) =>
    clocks.map((clock, i) => (crossesMidnight ? days[i] + " " : "") + clock.slice(0, length));
  if (spacing >= 60000n) return result("minute", labels(5));
  if (spacing >= 1000n) return result("second", labels(8));
  return result("millisecond", labels(12));
}
