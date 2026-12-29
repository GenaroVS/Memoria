import { expect, test } from "vitest";
import { clusterCaption, formatEventTime, timelineCaptions, type EventTime } from "./src/index";

const start = "1969-07-20T16:17:40.12-04:00";
test.each([
  ["1900", "2000", "year", "1969", "20 Jul 1969"],
  ["1969", "1970", "month", "Jul 1969", "20 Jul 1969"],
  ["1969-07", "1969-08", "day", "20 Jul 1969", "20 Jul 1969 · 20:17 UTC"],
  ["1969-07-20", "1969-07-21", "minute", "20:17 UTC", "20 Jul 1969 · 20:17:40 UTC"],
  [
    "1969-07-20T20:17Z",
    "1969-07-20T20:18Z",
    "second",
    "20:17:40 UTC",
    "20 Jul 1969 · 20:17:40 UTC",
  ],
  [
    "1969-07-20T20:17:40Z",
    "1969-07-20T20:17:41Z",
    "millisecond",
    "20:17:40.12 UTC",
    "20 Jul 1969 · 20:17:40.12 UTC",
  ],
])("uses %s to %s for %s captions", (from, end, resolution, compact, expanded) => {
  const view = timelineCaptions({ start: from, end });
  expect(view.resolution).toBe(resolution);
  expect(view.eventDates({ start })).toEqual({ compact, expanded, full: start });
});

test("a sliver of a second UTC day counts even when every tick falls on the first", () => {
  const view = timelineCaptions({ start: "1999-12-31T23:00Z", end: "2000-01-01T00:01Z" });
  expect(view.eventDates({ start: { value: "2000-01-01T01:00+01:00" } }).compact).toBe(
    "1 Jan 2000 · 00:00 UTC",
  );
});

test("never pads a minute-only source or loses the sign of a year", () => {
  const view = timelineCaptions({ start: "-000001-01-01", end: "-000001-01-01T00:00:01Z" });
  expect(view.eventDates({ start: "-000001-01-01T00:00Z" }).expanded).toBe(
    "1 Jan -000001 · 00:00 UTC",
  );
});

test("calendar units, uncertain occurrences, approximations and duration boundaries retain their wording", () => {
  const view = timelineCaptions({ start: "1900", end: "2000" });
  const cases: EventTime[] = [
    { start: "1969" },
    { start: "1969-07" },
    { start: "1969-07-20" },
    { start: { value: start, approximate: true } },
    { start: { earliest: "1968", latest: "1970" } },
    { start, end: "1969-07-20T20:17:41Z" },
  ];
  for (const time of cases) {
    const dates = view.eventDates(time);
    expect(dates.compact).toBe(formatEventTime(time));
    expect(dates.expanded).toBe(formatEventTime(time, "expanded"));
  }
});

test("whole-year clusters end before the exclusive boundary", () => {
  const caption = clusterCaption({
    kind: "cluster",
    count: 47,
    range: { start: "1920", end: "1930" },
    uncertainCoverage: true,
  });
  expect(caption.title).toBe("47 events in 1920–1929");
  expect(caption.duration).toBe("10 years");
  expect(caption.label).toContain("Coverage is uncertain");
  expect(
    clusterCaption({ kind: "cluster", count: 3, range: { start: "1999", end: "2000" } }).title,
  ).toBe("3 events in 1999");
});

test("partial cluster bounds preserve UTC milliseconds rather than rounding into another year", () => {
  const caption = clusterCaption({
    kind: "cluster",
    count: 2,
    range: { start: "2000-01-01T00:59:59.999+01:00", end: "2000" },
  });
  expect(caption.from).toBe("From 1999-12-31 23:59:59.999 UTC");
  expect(caption.until).toBe("Until 2000-01-01 00:00:00 UTC (exclusive)");
  expect(caption.duration).toBe("1 millisecond");
  expect(caption.uncertainty).toBeUndefined();
});

test("badge wording uses the shared instant for groups and half-open coverage for clusters", () => {
  const view = timelineCaptions({ start: "1900", end: "2000" });
  const range = { start: "1920", end: "1930" };
  expect(view.badgeText({ kind: "group", count: 2, start: "1920-01-01T00:00Z", range }).time).toBe(
    "1 Jan 1920",
  );
  expect(view.badgeText({ kind: "cluster", count: 2, range, uncertainCoverage: true }).time).toBe(
    "Approx. 1920–1929",
  );
});

test("headless badge actions distinguish shared starts, clipped zooms and full coverage", () => {
  const range = { start: "1900", end: "2000" };
  const { badgeText } = timelineCaptions(range);
  const group = badgeText({ kind: "group", count: 3, start: "1920-01-01T00:00Z", range });
  expect(group).toMatchObject({ action: "members", title: "3 simultaneous events" });
  expect(group.label).toContain("1920-01-01T00:00Z");
  const cluster = { kind: "cluster" as const, count: 3, range };
  expect(badgeText(cluster)).toMatchObject({
    action: "list",
    actionLabel: "Browse chronological list",
  });
  expect(badgeText(cluster, { start: "1910", end: "1980" })).toMatchObject({
    action: "zoom",
    target: { start: "1910-01-01T00:00:00.000Z", end: "1980-01-01T00:00:00.000Z" },
  });
});
