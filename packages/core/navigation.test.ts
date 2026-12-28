import { it, expect, vi } from "vitest";
import { createTimelineController, createMemoryProvider, type TimelineState } from "@memoria/core";
const event = { id: "a", title: "Alpha", categories: ["A"], time: { start: "2001" } };
const bounds = { start: "2000", end: "2010" };
const dataset = { datasetId: "test", version: "1", bounds, events: [event] };
it("publishes stable snapshots until unsubscribe and ignores invalid dates", () => {
  const c = createTimelineController(dataset);
  const seen: TimelineState[] = [];
  const stop = c.subscribe((s) => seen.push(s));
  const categories = ["A"];
  c.dispatch({ type: "filter", filters: { categories } });
  categories.push("B");
  const before = c.getState();
  expect(Reflect.set(before.filters.categories!, 0, "B")).toBe(false);
  for (const action of [
    { type: "brush", range: { start: "2001", end: "2001" } },
    { type: "scroll", date: "2000-02-31" },
  ] as const) {
    expect(c.dispatch(action)).toEqual({ ok: false, code: "invalid-range" });
    expect(c.getState()).toBe(before);
  }
  stop();
  c.dispatch({ type: "reset" });
  expect(seen).toEqual([
    {
      range: bounds,
      filters: { categories: ["A"] },
      selectedId: null,
      scrollAnchor: "2000",
      data: { status: "ready" },
    },
  ]);
});
it("rejects missing and excluded IDs without changing selection or anchor", () => {
  const c = createTimelineController(dataset);
  c.dispatch({ type: "select", id: "a" });
  const before = c.getState();
  expect(c.dispatch({ type: "select", id: "missing" })).toEqual({
    ok: false,
    code: "unknown-event",
  });
  expect(c.getState()).toBe(before);
  c.dispatch({ type: "select", id: null });
  expect(c.getState().selectedId).toBeNull();
  c.dispatch({ type: "scroll", date: "2002" });
  c.dispatch({ type: "filter", filters: { search: "beta" } });
  expect(c.getState().scrollAnchor).toBe("2002");
  expect(c.dispatch({ type: "select", id: "a" })).toEqual({ ok: false, code: "filtered-out" });
});
it("validates tentative IDs by detail even when a viewport contains only clusters", async () => {
  const provider = createMemoryProvider(dataset);
  const c = createTimelineController({
    ...provider,
    getViewport: async () => ({ ok: true, value: [{ kind: "cluster", range: bounds, count: 1 }] }),
  });
  for (const [id, error] of [
    ["missing", "unknown-event"],
    ["a", undefined],
    ["a", "filtered-out"],
  ] as const) {
    if (error === "filtered-out") {
      c.dispatch({ type: "filter", filters: { categories: ["B"] } });
      expect(c.dispatch({ type: "select", id })).toEqual({ ok: false, code: error });
      continue;
    }
    expect(c.dispatch({ type: "select", id })).toMatchObject({
      ok: true,
      state: { selectedId: id, data: { status: "loading" } },
    });
    await vi.waitFor(() => expect(c.getState().data.status).toBe("ready"));
    expect(c.getState().selectionError).toBe(error);
    expect(c.getState().selectedId).toBe(error ? null : id);
  }
  expect(c.dispatch({ type: "select", id: "missing" })).toEqual({
    ok: false,
    code: "unknown-event",
  });
});
it("cancels stale reads and recovers from a failed selection", async () => {
  let finish!: () => void;
  let aborted = false;
  let failed = false;
  const c = createTimelineController({
    ...createMemoryProvider(dataset),
    async getEvent(id, signal) {
      if (id === "old") {
        signal?.addEventListener("abort", () => {
          aborted = true;
        });
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        return { ok: false, code: "not-found", message: "missing" };
      }
      if (!failed) {
        failed = true;
        return { ok: false, code: "forbidden", message: "denied" };
      }
      return { ok: true, value: event };
    },
  });
  c.dispatch({ type: "select", id: "old" });
  c.dispatch({ type: "select", id: "a" });
  expect(aborted).toBe(true);
  await vi.waitFor(() => expect(c.getState().data).toEqual({ status: "error", code: "forbidden" }));
  c.dispatch({ type: "select", id: "a" });
  c.dispatch({ type: "scroll", date: "2003" });
  await vi.waitFor(() =>
    expect(c.getState()).toMatchObject({
      selectedId: "a",
      scrollAnchor: "2003",
      data: { status: "ready" },
    }),
  );
  const latest = c.getState();
  finish();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(c.getState()).toBe(latest);
});

it("reports a remote event outside the half-open range to subscribers", async () => {
  const c = createTimelineController(createMemoryProvider(dataset));
  c.dispatch({ type: "brush", range: { start: "2000", end: "2001" } });
  const seen: TimelineState[] = [];
  c.subscribe((snapshot) => seen.push(snapshot));
  c.dispatch({ type: "select", id: "a" });
  await vi.waitFor(() =>
    expect(seen).toMatchObject([
      { selectedId: "a", data: { status: "loading" } },
      { selectedId: null, selectionError: "filtered-out", data: { status: "ready" } },
    ]),
  );
});

it("clips cluster zooms, rejects stale targets and returns through ranges with current filters", () => {
  const c = createTimelineController(dataset);
  const zoom = (start: string, end: string, source = c.getState()) =>
    c.dispatch({ type: "zoomCluster", range: { start, end }, source });
  const initial = c.getState();
  c.dispatch({ type: "select", id: "a" });
  expect(zoom("2001", "2002", initial).ok).toBe(false);
  for (const [start, end] of [
    ["1990", "2015"],
    ["2011", "2012"],
    ["bad", "2001"],
    ["2003", "2002"],
  ] as const)
    expect(zoom(start, end).ok).toBe(false);
  expect(c.canReturn()).toBe(false);
  expect(c.getState().selectedId).toBe("a");
  expect(zoom("1990", "2005").ok).toBe(true);
  const first = c.getState().range;
  expect(first.start).toBe("2000-01-01T00:00:00.000Z");
  expect(c.getState().selectedId).toBeNull();
  expect(zoom("2002", "2009").ok).toBe(true);
  expect(c.getState().range.end).toBe(first.end);
  c.dispatch({ type: "filter", filters: { search: "Alpha" } });
  c.dispatch({ type: "returnRange" });
  expect(c.getState().range).toEqual(first);
  c.dispatch({ type: "returnRange" });
  expect(c.getState()).toMatchObject({
    range: bounds,
    filters: { search: "Alpha" },
    selectedId: null,
  });
  expect(c.canReturn()).toBe(false);
  zoom("2000", "2005");
  c.dispatch({ type: "reset" });
  expect(c.dispatch({ type: "returnRange" }).ok).toBe(false);
});
