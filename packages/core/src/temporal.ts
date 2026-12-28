import * as v from "valibot";
import type { EventTime, TimeRange } from "./time.js";

/** Half-open bounds in milliseconds from 1970-01-01 UTC. */
export interface Interval {
  readonly start: bigint;
  readonly end: bigint;
}

// Proleptic Gregorian leap counts need floor division even for years before 1 CE.
const dayMs = 86_400_000n;
function daysBeforeYear(year: bigint) {
  const y = year - 1n;
  return y * 365n + floorDiv(y, 4n) - floorDiv(y, 100n) + floorDiv(y, 400n);
}
function floorDiv(x: bigint, d: bigint) {
  return x / d - (x % d < 0n ? 1n : 0n);
}
const epoch = daysBeforeYear(1970n);

function monthLengths(days: bigint) {
  return [31, days === 366n ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
}
function calendar(value: string): Interval {
  const match = /^([+-]\d{6,}|\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) throw new RangeError("Expected an ISO calendar value");
  const year = BigInt(match[1]!);
  const month = Number(match[2] ?? 1),
    day = Number(match[3] ?? 1);
  const first = daysBeforeYear(year);
  const days = daysBeforeYear(year + 1n) - first;
  const months = monthLengths(days);
  const length = months[month - 1];
  if (!length || day < 1 || day > length) throw new RangeError("Invalid calendar date");
  const preceding = months.slice(0, month - 1).reduce((sum, n) => sum + n, 0);
  const start = (first - epoch + BigInt(preceding + day - 1)) * dayMs;
  return { start, end: start + (match[3] ? 1n : match[2] ? BigInt(length) : days) * dayMs };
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
    return { start: interval.start, end: (daysBeforeYear(next) - epoch) * dayMs };
  }
  if (exclusiveEnd && value.includes("T")) return { ...interval, end: interval.start };
  return interval;
}

// Invert the Gregorian day count without Date's year limits.
export function formatInstant(ms: bigint): string {
  const date = floorDiv(ms, dayMs);
  const days = date + epoch;
  const cycles = floorDiv(days, 146097n);
  let year = cycles * 400n + 1n;
  let upper = year + 400n;
  while (upper - year > 1n) {
    const mid = year + (upper - year) / 2n;
    if (daysBeforeYear(mid) <= days) year = mid;
    else upper = mid;
  }
  let day = Number(days - daysBeforeYear(year));
  const months = monthLengths(daysBeforeYear(year + 1n) - daysBeforeYear(year));
  let month = 0;
  while (day >= months[month]!) {
    day -= months[month]!;
    month++;
  }
  const pad = (v: number, n = 2) => String(v).padStart(n, "0");
  const prefix =
    year < 0n
      ? "-" + String(-year).padStart(6, "0")
      : year > 9999n
        ? "+" + String(year).padStart(6, "0")
        : String(year).padStart(4, "0");
  const clock = Number(ms - date * dayMs);
  return (
    prefix +
    "-" +
    pad(month + 1) +
    "-" +
    pad(day + 1) +
    "T" +
    pad(Math.floor(clock / 3600000)) +
    ":" +
    pad(Math.floor(clock / 60000) % 60) +
    ":" +
    pad(Math.floor(clock / 1000) % 60) +
    "." +
    pad(clock % 1000, 3) +
    "Z"
  );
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
