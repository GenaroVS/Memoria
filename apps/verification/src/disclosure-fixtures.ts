import type { EventDataset } from "@memoria/core";
import { distributions, generate, seededRandom } from "./generate.ts";

export const scenarios = [...distributions, "chain", "shuffled", "equal", "skewed"] as const;
export type Scenario = (typeof scenarios)[number];
export function fixture(
  distribution: Scenario,
  events: number,
  years = 1000,
  seed = 42,
): EventDataset {
  const start = String(2030 - years),
    end = "2030";
  if (
    distribution !== "chain" &&
    distribution !== "shuffled" &&
    distribution !== "equal" &&
    distribution !== "skewed"
  ) {
    return generate({
      distribution,
      events,
      start,
      end,
      seed,
      categories: 8,
      durations: 0.2,
      uncertainty: 0.1,
      scored: 0.8,
    });
  }
  const datasetId = distribution,
    version = JSON.stringify(distribution === "shuffled" ? [events, years, seed] : [events, years]);
  const scores = Array.from({ length: events }, (_, i) => i / events);
  if (distribution === "shuffled") {
    const random = seededRandom(seed);
    for (let i = events - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [scores[i], scores[j]] = [scores[j]!, scores[i]!];
    }
  }
  const provenance = {
    datasetId,
    datasetVersion: version,
    engine: "synthetic",
    engineVersion: "1",
    rubricVersion: "1",
  };
  const first = Date.parse(start),
    gap = Math.floor((Date.parse(end) - first) / events);
  return {
    datasetId,
    version,
    events: Array.from({ length: events }, (_, i) => {
      const id = String(i);
      const importance = distribution === "skewed" && i === Math.floor(events / 2) ? 5 : 1;
      return {
        id,
        title: "Event " + i,
        time: { start: new Date(first + i * gap).toISOString() },
        categories: [distribution],
        scores: {
          eventId: id,
          provenance,
          importance,
          relevance: distribution === "chain" || distribution === "shuffled" ? scores[i]! : 0,
        },
      };
    }),
  };
}
