import type { EventDate, EventQuery, TimeRange, TimelineEvent } from "@memoria/core";

// Independent UTC oracle. Map any astronomical year into a native Date cycle.
function date(value: string, end = false) {
  const [, digits, tail] = /^([+-]?\d+)(.*)$/.exec(value)!;
  const year = BigInt(digits!);
  const mapped = 2000n + (((year % 400n) + 400n) % 400n);
  const offset = ((year - mapped) / 400n) * 146097n * 86400000n;
  if (tail!.includes("T")) return offset + BigInt(Date.parse(mapped + tail!));
  const parts = tail!.split("-");
  const month = Number(parts[1] ?? 1) - 1;
  const day = Number(parts[2] ?? 1);
  const inc = end ? 1 : 0;
  return (
    offset +
    BigInt(
      Date.UTC(
        Number(mapped) + (parts.length === 1 ? inc : 0),
        month + (parts.length === 2 ? inc : 0),
        day + (parts.length === 3 ? inc : 0),
      ),
    )
  );
}
function boundary(input: EventDate, end: boolean, point = false) {
  if (typeof input === "object" && "latest" in input)
    return boundary(end ? input.latest! : input.earliest!, end, point);
  const value = typeof input === "string" ? input : input.value!;
  if (end && typeof input === "object" && input.precision) {
    const years = {
      century: 100n,
      millennium: 1000n,
      "million-years": 1000000n,
      "billion-years": 1000000000n,
    };
    return date(String(BigInt(value) + years[input.precision]));
  }
  return date(value, end) + (point && end && value.includes("T") ? 1n : 0n);
}
export function reference(events: readonly TimelineEvent[]) {
  const rows = events.map((event) => ({
    event,
    start: boundary(event.time.start, false),
    end: boundary(event.time.end ?? event.time.start, true, event.time.end === undefined),
  }));
  rows.sort((a, b) =>
    a.start === b.start
      ? a.event.id === b.event.id
        ? 0
        : a.event.id < b.event.id
          ? -1
          : 1
      : a.start < b.start
        ? -1
        : 1,
  );
  return function scan({ range, filters }: EventQuery = {}) {
    const from = range && date(range.start),
      until = range && date(range.end);
    const matches = (wanted?: readonly string[], values?: readonly string[]) =>
      !wanted?.length || wanted.some((w) => values?.includes(w));
    const term = filters?.search?.trim().toLowerCase();
    return rows
      .filter(({ start, end, event: e }) => {
        if (from !== undefined && until !== undefined && (start >= until || end <= from))
          return false;
        if (!matches(filters?.categories, e.categories) || !matches(filters?.tags, e.tags))
          return false;
        return (
          !term ||
          [e.title, e.summary, ...(e.entities ?? []), ...(e.categories ?? []), ...(e.tags ?? [])]
            .join("\n")
            .toLowerCase()
            .includes(term)
        );
      })
      .map((r) => r.event);
  };
}

// Use provider bucket edges to construct reproducible windows at any scale.
export function windowOf(ranges: readonly TimeRange[], start: number, length: number): TimeRange {
  return {
    start: ranges[start]!.start,
    end: ranges[Math.min(start + length, ranges.length) - 1]!.end,
  };
}
