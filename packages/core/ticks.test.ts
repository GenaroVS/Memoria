import { expect, test } from "vitest";
import { tickCandidates, normalizeRange, normalizeEventTime } from "./src/index";

test.each([
  ["2000", "2000-01-01T00:00:00.001Z", "millisecond", 1, "00:00:00.000"],
  ["2000", "2000-01-02", "minute", 5, "02:24"],
  ["2000", "2000-01-11", "day", 5, "2000-01-02"],
  ["1900", "2000", "year", 5, "1910"],
  ["-000100", "0000", "year", 5, "-000090"],
  ["-13800000000", "-12800000000", "year", 5, "-13700000000"],
] as const)("samples %s through %s at %s resolution", (start, end, resolution, count, first) => {
  const range = { start, end };
  const result = tickCandidates(range);
  expect(result.resolution).toBe(resolution);
  expect(result.ticks).toHaveLength(count);
  expect(result.ticks[0]?.text).toBe(first);
  const bounds = normalizeRange(range);
  let previous = bounds.start - 1n;
  for (const tick of result.ticks) {
    const time = normalizeEventTime({ start: tick.date }).start;
    expect(time).toBeGreaterThan(previous);
    expect(time).toBeLessThan(bounds.end);
    previous = time;
  }
});

test.each(["2000-01-05T23:59:59.999Z", "2000-01-06", "2000-01-06T00:00:00.001Z"])(
  "daily labels are stable through %s",
  (end) => {
    const { ticks } = tickCandidates({ start: "2000", end });
    expect(ticks.map((t) => t.text)).toEqual([
      "2000-01-01",
      "2000-01-02",
      "2000-01-03",
      "2000-01-04",
      "2000-01-05",
    ]);
  },
);
test("context survives midnight, calendar transitions and subsecond sampling", () => {
  const labels = (start: string, end: string) =>
    tickCandidates({ start, end }).ticks.map((t) => t.text);
  expect(labels("1999-12-31T23:58Z", "2000-01-01T00:03Z")).toEqual([
    "1999-12-31 23:58",
    "1999-12-31 23:59",
    "2000-01-01 00:00",
    "2000-01-01 00:01",
    "2000-01-01 00:02",
  ]);
  expect(labels("1999-11", "2000-04")).toEqual([
    "1999-11",
    "1999-12",
    "2000-01",
    "2000-02",
    "2000-03",
  ]);
  expect(labels("2000", "2000-01-01T00:00:10Z")[0]).toBe("00:00:01");
  expect(labels("2000", "2000-01-01T00:00:00.010Z")).toEqual([
    "00:00:00.001",
    "00:00:00.003",
    "00:00:00.005",
    "00:00:00.007",
    "00:00:00.009",
  ]);
});
