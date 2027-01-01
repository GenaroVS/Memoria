import { it, expect } from "vitest";
import { fit, layout, positionAt, prepareDataset, stepThreshold } from "./model";
it.each(["uniform", "mixed", "chain", "simultaneous", "sparse"] as const)(
  "brush finds the largest fitting rank in %s",
  (distribution) => {
    const { streams, bounds } = prepareDataset(distribution, {
      events: 50,
      years: 1000,
      seed: 42,
    })();
    for (const stream of streams) {
      for (const [from, to] of [
        [0n, 100n],
        [40n, 50n],
        [20n, 22n],
        [49n, 51n],
      ] as const) {
        const date = (percent: bigint) =>
          bounds.start + ((bounds.end - bounds.start) * percent) / 100n;
        const a = date(from),
          b = date(to);
        const { focus, threshold } = fit(stream, bounds, a, b, 360);
        let expected = 0;
        for (let n = 0; n <= stream.candidateCount; n++) {
          const view = layout(stream, n, bounds);
          const mid = positionAt(view, focus);
          if (mid - positionAt(view, a) <= 140 && positionAt(view, b) - mid <= 140) expected = n;
        }
        expect(threshold).toBe(expected);
      }
    }
  },
);
it("supports a brush between presets and steps to either adjacent rank", () => {
  const { streams, bounds } = prepareDataset("uniform", { events: 100, years: 1000, seed: 42 })();
  const stream = streams[0]!;
  const at = (x: bigint) => bounds.start + ((bounds.end - bounds.start) * x) / 100n;
  const { threshold } = fit(stream, bounds, at(40n), at(50n), 360);
  expect(stream.thresholds).not.toContain(threshold);
  expect(stepThreshold([10, 20, 40, 80], 57, 1)).toBe(80);
  expect(stepThreshold([10, 20, 40, 80], 57, -1)).toBe(40);
});
