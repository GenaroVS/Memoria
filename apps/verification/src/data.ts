import { readFileSync } from "node:fs";
import type {
  EventDataset,
  TimelineEvent,
  EventTime,
  Importance,
  EventScores,
} from "@memoria/core";

export const distributions = [
  "uniform",
  "bursty",
  "sparse",
  "simultaneous",
  "overlap",
  "deep",
  "unscored",
  "dominant",
  "mixed",
  "malformed",
] as const;
export type Distribution = (typeof distributions)[number];
export interface Config {
  seed: number;
  events: number;
  distribution: Distribution;
  categories: number;
  durations: number;
  uncertainty: number;
  scored: number;
  start: string;
  end: string;
}

export function generate(c: Config): EventDataset {
  let state = c.seed >>> 0;
  function random() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  }
  const low = Date.parse(c.start),
    high = Date.parse(c.end);
  if (!(high > low)) throw Error("Generator needs a valid increasing ISO date range");
  const iso = (ms: number) => new Date(ms).toISOString();
  const datasetId = "synthetic-" + c.distribution;
  const version = JSON.stringify(c);
  const provenance = {
    datasetId,
    datasetVersion: version,
    engine: "synthetic",
    engineVersion: "1",
    rubricVersion: "1",
  };
  const events: TimelineEvent[] = [];
  for (let i = 0; i < c.events; i++) {
    const id = String(i);
    const mode = c.distribution;
    let fraction = random();
    if (mode === "bursty") fraction = (Math.floor(random() * 8) + fraction * 0.05) / 8;
    if (mode === "sparse") fraction = i === 0 ? 0 : i === 1 ? 0.999 : 0.5 + fraction / 10000;
    const ms = low + Math.floor(fraction * (high - low));
    const span = Math.max(1, Math.floor(((high - low) * random()) / 50));
    let time: EventTime = { start: iso(ms) };
    if (random() < c.durations) time = { start: iso(ms), end: iso(Math.min(ms + span, high)) };
    else if (random() < c.uncertainty)
      time = { start: { earliest: iso(ms), latest: iso(Math.min(ms + span, high - 1)) } };
    if (mode === "overlap") time = { start: iso(low + Math.floor((ms - low) / 3)), end: iso(high) };
    if (mode === "simultaneous") time = { start: iso(low) };
    if (mode === "deep")
      time = { start: "-" + String(Math.floor(fraction * 13800000000) + 1).padStart(6, "0") };
    if (mode === "mixed") {
      const dates = ["0000", "-000043", "2000-02-29", "2024-09", "2026-01-01T04:00:00.001+04:00"];
      if (i % 2 === 0) time = { start: dates[i % dates.length]! };
    }
    if (mode === "malformed" && i % 10 === 9) time = { start: "2025-02-30" };
    const category =
      mode === "dominant" && random() < 0.95 ? 0 : Math.floor(random() * c.categories);
    const scores =
      mode !== "unscored" && random() < c.scored
        ? {
            eventId: id,
            provenance,
            importance: (1 + Math.floor(random() * 5)) as Importance,
            relevance: random(),
            influence: random(),
            statistical: random(),
          }
        : undefined;
    events.push({
      id,
      title: "Event " + i,
      time,
      categories: ["topic-" + category],
      tags: ["group-" + (i % 7)],
      scores,
    });
  }
  return { datasetId, version, events };
}

export function json(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw Error("Cannot read JSON file: " + path);
  }
}
export function datasetFile(path: string): EventDataset {
  const data = json(path);
  if (Array.isArray(data)) return { datasetId: "local", version: "1", events: data };
  if (!data || typeof data !== "object" || !("events" in data) || !Array.isArray(data.events))
    throw Error("Expected an EventDataset or an array of events");
  return data as EventDataset; // validated by the provider
}

export function applyScores(data: EventDataset, path: string): EventDataset {
  const rows = json(path);
  if (!Array.isArray(rows)) throw Error("Expected an array of EventScores");
  const byId = new Map<string, EventScores>();
  for (const row of rows) {
    if (typeof row?.eventId !== "string" || byId.has(row.eventId))
      throw Error("Expected unique score eventIds");
    byId.set(row.eventId, row);
  }
  const events = data.events.map((e) => {
    const scores = byId.get(e?.id);
    byId.delete(e?.id);
    return { ...e, scores };
  });
  if (byId.size) throw Error("Scores contain unknown event IDs");
  return { ...data, events };
}
