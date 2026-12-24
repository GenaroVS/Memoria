import { expect, test } from "vitest";
import { tickCandidates, normalizeRange, normalizeEventTime } from "./src/index";

test.each([
  ["2000", "2000-01-01T00:00:00.001Z", "millisecond", 1, "00:00:00.000"],
  ["2000", "2000-01-02", "millisecond", 5, "02:24:00.000"],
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
