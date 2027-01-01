import { readFileSync } from "node:fs";
import type { EventDataset, EventScores } from "@memoria/core";
export * from "./generate.ts";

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
