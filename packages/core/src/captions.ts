import { clusterTarget } from "./navigation.js";
import type { ViewportItem } from "./provider.js";
import type { EventTime, TimeRange } from "./time.js";
import {
  type Interval,
  exact,
  formatEventTime,
  formatInstant,
  normalizeEventTime,
  normalizeRange,
  tickCandidates,
} from "./temporal.js";

export interface EventDateCaptions {
  readonly compact: string;
  readonly expanded: string;
  readonly full: string;
}

const months = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

/** Resolve dates at the axis resolution before layout removes colliding ticks. */
export function timelineCaptions(range: TimeRange) {
  const axis = tickCandidates(range);
  const { start, end } = normalizeRange(range);
  // The exclusive midnight at the end of a single day adds no ambiguity.
  const multipleDays = formatInstant(start).split("T")[0] !== formatInstant(end - 1n).split("T")[0];

  function eventDates(time: EventTime): EventDateCaptions {
    const full = formatEventTime(time, "expanded");
    if (time.end !== undefined || !exact(time.start)) {
      return { compact: formatEventTime(time), expanded: full, full };
    }

    const instant = formatInstant(normalizeEventTime(time).start);
    const calendar = instant.split("T")[0]!;
    const year = calendar.slice(0, -6);
    const month = months[Number(calendar.slice(-5, -3)) - 1] + " " + year;
    const day = Number(calendar.slice(-2)) + " " + month;
    if (axis.resolution === "year") return { compact: year, expanded: day, full };
    if (axis.resolution === "month") return { compact: month, expanded: day, full };

    // UTC normalization pads seconds and milliseconds. Keep only the written precision.
    const source = typeof time.start === "string" ? time.start : time.start.value!;
    const writtenClock = source.split("T")[1]!.split(/[Z+-]/)[0]!;
    const clock = instant.slice(-13, -1).slice(0, writtenClock.length);
    const minutes = clock.slice(0, 5);
    const seconds = clock.slice(0, 8);
    const withDate = (value: string) => day + " · " + value + " UTC";
    if (axis.resolution === "day") return { compact: day, expanded: withDate(minutes), full };
    const compact =
      axis.resolution === "minute" ? minutes : axis.resolution === "second" ? seconds : clock;
    return {
      compact: multipleDays ? withDate(compact) : compact + " UTC",
      expanded: withDate(axis.resolution === "millisecond" ? clock : seconds),
      full,
    };
  }
  function badgeText(item: Exclude<ViewportItem, { kind: "event" }>, bounds: TimeRange = range) {
    if (item.kind === "group") {
      const title = item.count + " simultaneous events";
      return {
        action: "members" as const,
        label: title + " at " + item.start + ". Browse members",
        title,
        start: item.start,
        compact: "simultaneous events",
        narrow: "at once",
        time: eventDates({ start: item.start }).expanded,
      };
    }
    const preview = clusterCaption(item);
    const target = clusterTarget(item.range, range, bounds);
    const action = target
      ? ({ action: "zoom", target, actionLabel: "Zoom into interval" } as const)
      : ({ action: "list", target: undefined, actionLabel: "Browse chronological list" } as const);
    const compact = item.count === 1 ? "event in range" : "events in range";

    return {
      ...action,
      label: preview.label + (target ? ". Zoom into interval" : ". Inspect interval"),
      preview,
      compact,
      narrow: "in range",
      time: (item.uncertainCoverage ? "Approx. " : "") + preview.interval,
    };
  }
  return { ...axis, eventDates, badgeText };
}

export function elapsedTime(interval: Interval, dates: [string, string]) {
  const [start, end] = dates;
  const years = BigInt(end.slice(0, -20)) - BigInt(start.slice(0, -20));
  const ms = interval.end - interval.start;
  const unit =
    years > 0n && start.slice(-20) === end.slice(-20)
      ? "year"
      : ms % 86400000n === 0n
        ? "day"
        : ms % 1000n === 0n
          ? "second"
          : "millisecond";
  const elapsed =
    unit === "year" ? years : unit === "day" ? ms / 86400000n : unit === "second" ? ms / 1000n : ms;
  return elapsed + " " + unit + (elapsed === 1n ? "" : "s");
}

export function clusterCaption(item: Extract<ViewportItem, { kind: "cluster" }>) {
  const interval = normalizeRange(item.range);
  const dates: [string, string] = [formatInstant(interval.start), formatInstant(interval.end)];
  const [start, end] = dates;
  const wholeYears = dates.every((d) => d.endsWith("-01-01T00:00:00.000Z"));
  const first = start.slice(0, -20);
  const last = formatInstant(interval.end - 1n).slice(0, -20);
  const years = first === last ? first : first + "–" + last;
  const midnight = dates.every((d) => d.endsWith("T00:00:00.000Z"));
  const boundary = (d: string) =>
    midnight ? d.slice(0, -14) + " UTC" : d.replace("T", " ").replace(/(\.000)?Z$/, " UTC");
  const from = "From " + boundary(start);
  const until = "Until " + boundary(end) + " (exclusive)";
  const title =
    item.count +
    (item.count === 1 ? " event" : " events") +
    " in " +
    (wholeYears ? years : "this interval");
  const uncertainty = item.uncertainCoverage ? "Coverage is uncertain" : undefined;
  const duration = elapsedTime(interval, dates);
  const label = [title, from, until, duration, uncertainty].filter(Boolean).join(". ");
  return {
    title,
    from,
    until,
    duration,
    uncertainty,
    label,
    interval: wholeYears ? years : from + " " + until,
  };
}

export type BadgeText = ReturnType<ReturnType<typeof timelineCaptions>["badgeText"]>;
