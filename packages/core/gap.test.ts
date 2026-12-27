import { test, expect } from "vitest";
import { measure, place, type ViewportItem } from "./src/index";
const items: ViewportItem[] = [1900, 1902, 1904, 1906].map((year) => ({
  kind: "event",
  event: { id: String(year), title: "Survey", time: { start: String(year) } },
}));
for (const minute of ["00", "01"]) {
  const start = "1999-01-01T00:" + minute + ":00Z";
  items.push({
    kind: "group",
    count: 2,
    start,
    range: { start, end: start.replace("Z", ".001Z") },
  });
}
for (const width of [350, 1600])
  test("reserve measured break text at " + width, () => {
    const frame = measure({ width, height: 640, compact: { width: 240, height: 44 } })!;
    const input = {
      frame,
      items,
      complete: true,
      range: { start: "1900", end: "2000" },
      badges: items.map(() => ({ width: 26, height: 28 })),
    };
    const result = place(input);
    expect(result.breaks).toHaveLength(1);
    const b = result.breaks[0]!;
    expect(b.boundaries).toBe("1907–1999");
    expect(b.duration).toBe("92 years compressed");
    for (const badge of result.badges) {
      expect(badge.anchor).toBe(result.scale.project(result.marks[badge.index]!.start));
      for (const box of [b.marker, b.note]) {
        const from = frame.vertical ? box.y : box.x;
        const end = from + (frame.vertical ? box.height : box.width);
        expect(end <= badge.at || from >= badge.at + badge.span).toBe(true);
      }
    }
    expect(
      place({
        ...input,
        breakMetrics: { symbol: { width: 20, height: 20 }, character: { width: 120, height: 80 } },
      }).breaks,
    ).toHaveLength(0);
  });
