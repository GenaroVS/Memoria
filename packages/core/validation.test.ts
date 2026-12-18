import { expect, test } from "vitest";
import { validateDataset } from "./src/index.js";
const base = { datasetId: "history", version: "v1" };
const event = { id: "first", title: "First", time: { start: "2024-02-29" } };
test("keeps valid rows and identifies the original positions of bad rows", () => {
  const input = {
    ...base,
    events: [
      event,
      { ...event, id: "bad", time: { start: "1900-02-29" } },
      event,
      { ...event, title: " " },
    ],
  };
  const result = validateDataset(input);
  expect(result.dataset?.events).toEqual([event]);
  expect(result.issues.map((i) => [i.code, i.path])).toEqual([
    ["invalid-time", ["events", 1, "time", "start"]],
    ["duplicate-id", ["events", 2, "id"]],
    ["invalid-event", ["events", 3, "title"]],
  ]);
  expect(input.events).toHaveLength(4);
});
test("retains zero scores and removes only incompatible ratings", () => {
  const provenance = {
    datasetId: "history",
    datasetVersion: "v1",
    engine: "memoria",
    engineVersion: "1",
    rubricVersion: "1",
  };
  const scores = { eventId: "first", influence: 0, importance: 4, provenance };
  const scored = { ...event, scores };
  expect(validateDataset({ ...base, events: [scored] }).dataset?.events).toEqual([scored]);
  for (const change of [
    { importance: 6 },
    { eventId: "other" },
    { provenance: { ...provenance, datasetVersion: "old" } },
    { influence: Infinity },
    { override: { importance: 3, rationale: "" } },
  ]) {
    const result = validateDataset({
      ...base,
      events: [{ ...event, scores: { ...scores, ...change } }],
    });
    expect(result.dataset?.events).toEqual([event]);
    expect(result.issues[0]?.code).toBe("invalid-score");
  }
});
test("reports invalid envelopes separately from individual time and metadata errors", () => {
  for (const input of [null, {}, { ...base, events: [], bounds: { start: "2026", end: "2025" } }]) {
    expect(validateDataset(input).dataset).toBeNull();
  }
  for (const change of [
    { time: { start: "2024-01-01T10:00" } },
    { time: { start: { value: "2023", timeZone: "bad/zone" } } },
    { time: { start: "2026", end: "2025" } },
    { time: { start: { earliest: "2025", latest: "2024" } } },
    { time: { start: "2025-11-31" } },
    { time: { start: "2024-01-01T24:00Z" } },
    { time: { start: null } },
    { observations: [{ metric: "test", source: "foo", value: 4, observedAt: "nope" }] },
    { citations: [{ url: "javascript:alert(1)" }] },
    { tags: [false] },
  ]) {
    const result = validateDataset({ ...base, events: [{ ...event, ...change }, event] });
    expect(result.dataset?.events).toEqual([event]);
    expect(result.issues.length).toBeGreaterThan(0);
  }
});
