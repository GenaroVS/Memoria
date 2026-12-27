import { expect, test } from "vitest";
import { formatEventTime } from "./src/index";
test("one uncertain occurrence differs from an interval", () => {
  const point = { start: { earliest: "1921", latest: "1925" } };
  const span = { start: "1921", end: "1925" };
  expect(formatEventTime(point)).toBe("Between 1921 and 1925");
  expect(formatEventTime(span)).toBe("1921 – 1925");
  expect(formatEventTime(point, "expanded")).toBe("Occurred sometime between 1921 and 1925");
  expect(formatEventTime(span, "expanded")).toBe("From 1921 through 1925");
});
test("each uncertain endpoint retains its own meaning", () => {
  const start = { earliest: "1900", latest: "1902" },
    end = { earliest: "1910", latest: "1915" };
  expect(formatEventTime({ start, end })).toBe(
    "Started between 1900 and 1902 · Ended between 1910 and 1915",
  );
  expect(formatEventTime({ start, end: { value: "2000", approximate: true } })).toContain(
    "Approx. 2000",
  );
  expect(formatEventTime({ start: { value: "1800", precision: "century" }, end })).toContain(
    "1800 (century)",
  );
});
