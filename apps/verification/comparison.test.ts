import { progressive } from "./src/progressive.ts";
import { expect, it } from "vitest";
import { createMemoryProvider } from "@memoria/core";
import { scenarios, fixture } from "./src/disclosure-fixtures.ts";
import { strategies } from "../playground/src/comparison/strategies.ts";

it.each(scenarios)(
  "preserves complete, nested, deterministic %s representations",
  (distribution) => {
    const dataset = fixture(distribution, 100);
    const provider = createMemoryProvider(dataset);
    const reversed = createMemoryProvider({ ...dataset, events: dataset.events.toReversed() });
    for (const { policy } of strategies) {
      const stream = provider.prepareDisclosure(policy);
      const other = reversed.prepareDisclosure(policy);
      const levels = dataset.events.map((e) => stream.minimumLevel(e.id));
      expect(levels).toEqual(dataset.events.map((e) => other.minimumLevel(e.id)));
      expect(dataset.events.map((e) => stream.disclosureRank(e.id))).toEqual(
        dataset.events.map((e) => other.disclosureRank(e.id)),
      );
      expect(stream.candidates.map((c) => c.rank).sort((a, b) => a - b)).toEqual(
        Array.from({ length: stream.candidateCount }, (_, i) => i + 1),
      );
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
it("distinguishes both rankings on the same priorities and times", () => {
  const data = fixture("uniform", 100);
  const provider = createMemoryProvider(data);
  const assignments = strategies.map(({ policy }) => {
    const stream = provider.prepareDisclosure(policy);
    return data.events.map((e) => stream.minimumLevel(e.id)).join(",");
  });
  expect(new Set(assignments).size).toBe(2);
});

it("exposes chain suppression, tie dispersion and retention of an isolated score spike", () => {
  const ranked = (name: "chain" | "skewed" | "equal") =>
    createMemoryProvider(fixture(name, 1000)).prepareDisclosure({ version: "test" });
  const chain = ranked("chain");
  expect(chain.candidates.filter((c) => c.rank <= 10)).toEqual(chain.candidates.slice(-10));
  expect(ranked("skewed").disclosureRank("500")).toBe(1);
  const equal = ranked("equal");
  for (let i = 0; i < 1000; i += 200)
    expect(equal.candidates.slice(i, i + 200).some((c) => c.rank <= 10)).toBe(true);
});

it("preserves nearby millisecond gaps far from the first progressive candidate", () => {
  const start = 10n ** 17n;
  expect(
    progressive([
      { start: 0n, priority: 0 },
      { start, priority: 1 },
      { start: start + 1n, priority: 0 },
      { start: start + 2n, priority: 0 },
    ]),
  ).toEqual([1, 0, 3, 2]);
});

it("breaks rounded progressive utility ties by exact distance for equal priorities", () => {
  const gap = 10n ** 16n;
  expect(
    progressive([
      { start: 0n, priority: 0 },
      { start: gap, priority: 1 },
      { start: 2n * gap + 1n, priority: 0 },
    ]),
  ).toEqual([1, 2, 0]);
});
