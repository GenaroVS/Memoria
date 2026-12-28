import type { EventTime, TimeRange } from "./time.js";
import {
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
  return { ...axis, eventDates };
}
