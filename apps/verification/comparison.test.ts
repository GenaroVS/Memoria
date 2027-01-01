import { expect, it } from "vitest";
import { createMemoryProvider } from "@memoria/core";
import { distributions, generate } from "./src/generate.ts";
import { strategies } from "../playground/src/comparison/strategies.ts";

it.each(distributions)(
  "preserves complete, nested, deterministic %s representations",
  (distribution) => {
    const dataset = generate({
      seed: 42,
      events: 100,
      start: "1030",
      end: "2030",
      distribution,
      categories: 8,
      durations: 0.2,
      uncertainty: 0.1,
      scored: 0.8,
    });
    const provider = createMemoryProvider(dataset);
    const reversed = createMemoryProvider({ ...dataset, events: dataset.events.toReversed() });
    for (const { policy } of strategies) {
      const stream = provider.prepareDisclosure(policy);
      const other = reversed.prepareDisclosure(policy);
      const levels = dataset.events.map((e) => stream.minimumLevel(e.id));
      expect(levels).toEqual(dataset.events.map((e) => other.minimumLevel(e.id)));
      const total = levels.filter((l) => l !== undefined).length;
      expect(total).toBe(distribution === "malformed" ? 90 : 100);
      for (let level = 0; level < stream.levelCount; level++) {
        const items = stream.items(level);
        let shown = 0,
          hidden = 0;
        for (const item of items) {
          if (item.kind === "cluster") hidden += item.count;
          else shown += item.kind === "event" ? 1 : item.count;
        }
        expect(shown).toBe(levels.filter((l) => l !== undefined && l <= level).length);
        expect(shown + hidden).toBe(total);
        if (level === stream.levelCount - 1) expect(hidden).toBe(0);
        if (distribution === "simultaneous")
          expect(items).toMatchObject([{ kind: "group", count: 100 }]);
      }
    }
  },
);
it("distinguishes the three strategies on the same priorities and times", () => {
  const data = generate({
    seed: 42,
    events: 100,
    start: "1030",
    end: "2030",
    distribution: "uniform",
    categories: 8,
    durations: 0.2,
    uncertainty: 0.1,
    scored: 0.8,
  });
  const provider = createMemoryProvider(data);
  const assignments = strategies.map(({ policy }) => {
    const stream = provider.prepareDisclosure(policy);
    return data.events.map((e) => stream.minimumLevel(e.id)).join(",");
  });
  expect(new Set(assignments).size).toBe(4);
});
