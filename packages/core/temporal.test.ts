import { expect, test } from "vitest";
import { formatInstant, normalizeEventTime, normalizeRange, intersects } from "./src/index.js";

test("a month is a single point at month precision, including leap day", () => {
  const feb = normalizeEventTime({ start: "2024-02" });
  expect(feb).toMatchObject({ kind: "point", start: 1706745600000n, end: 1709251200000n });
  expect(intersects(feb, normalizeRange({ start: "2024-02-29", end: "2024-03-01" }))).toBe(true);
  expect(intersects(feb, normalizeRange({ start: "2024-03", end: "2024-04" }))).toBe(false);
});
test("offsets preserve exact milliseconds and timestamp ends are exclusive", () => {
  const span = normalizeEventTime({
    start: "1969-12-31T19:00:00.001-05:00",
    end: "1970-01-01T00:00:01Z",
  });
  expect(span).toMatchObject({ kind: "duration", start: 1n, end: 1000n });
  expect(intersects(span, normalizeRange({ start: "1970-01-01T00:00:01Z", end: "1971" }))).toBe(
    false,
  );
});
test("uncertainty changes the possible extent while retaining event kind", () => {
  const start = { earliest: "2026-03-01", latest: "2026-03-05" };
  const point = normalizeEventTime({ start });
  expect(point).toEqual({
    kind: "point",
    ...normalizeRange({ start: "2026-03-01", end: "2026-03-06" }),
  });
  const span = normalizeEventTime({ start, end: { value: "2026-04", approximate: true } });
  expect(intersects(span, normalizeRange({ start: "2026-03-17", end: "2026-03-19" }))).toBe(true);
  expect(span.end).toBe(normalizeRange({ start: "2026", end: "2026-05" }).end);
});
test("expanded years retain millisecond precision beyond Date in both directions", () => {
  const start = { value: "-13800000000", precision: "billion-years" as const };
  const age = normalizeEventTime({ start });
  expect(age.end).toBe(normalizeEventTime({ start: "-12800000000" }).start);
  expect(normalizeEventTime({ start: "0000" }).start).toBe(-62167219200000n);
  expect(
    normalizeEventTime({ start: "+1000000000-01-01T00:00:00.001Z" }).start -
      normalizeEventTime({ start: "+1000000000" }).start,
  ).toBe(1n);
});
test("an uncertain timestamp end remains exclusive at the latest possible instant", () => {
  const end = { earliest: "2026-03-01T05:00Z", latest: "2026-03-01T06:00Z" };
  const span = normalizeEventTime({ start: "2026-02", end });
  expect(intersects(span, normalizeRange({ start: end.latest, end: "2026-04" }))).toBe(false);
});

test.each([
  "-13800000000-02-29T23:59:59.999Z",
  "-000001-12-31T23:59:59.999Z",
  "0000-02-29T00:00:00.000Z",
  "0099-01-01T00:00:00.000Z",
  "1969-12-31T23:59:59.999Z",
  "+1000000000-02-29T00:00:00.001Z",
])("round-trips Gregorian cycles at %s", (start) => {
  expect(formatInstant(normalizeEventTime({ start }).start)).toBe(start);
});
