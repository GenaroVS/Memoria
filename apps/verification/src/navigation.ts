import assert from "node:assert/strict";
import { createTimelineController } from "@memoria/core";
import dataset from "../fixtures/apollo.json" with { type: "json" };

export function navigateApollo() {
  const timeline = createTimelineController(dataset);
  const initial = timeline.getState();
  const range = { start: "1969", end: "1970" };
  const filters = { categories: ["Landing"] };
  const brushed = { ...initial, range, scrollAnchor: "1969" };
  assert.equal(timeline.dispatch({ type: "brush", range }).ok, true);
  assert.deepEqual(timeline.getState(), brushed);
  timeline.dispatch({ type: "filter", filters });
  assert.deepEqual(timeline.getState(), { ...brushed, filters });
  timeline.dispatch({ type: "select", id: "11" });
  const selected = { ...brushed, filters, selectedId: "11" };
  assert.deepEqual(timeline.getState(), selected);
  timeline.dispatch({ type: "scroll", date: "1969-07-20" });
  assert.deepEqual(timeline.getState(), { ...selected, scrollAnchor: "1969-07-20" });
  timeline.dispatch({ type: "reset" });
  assert.deepEqual(timeline.getState(), initial);
}

if (import.meta.main) navigateApollo();
