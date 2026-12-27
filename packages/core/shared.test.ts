import { test, expect } from "vitest";
import { createMemoryProvider, type EventProvider } from "./src/index";
test("offset ties page independently of coarse dates and crossing spans", async () => {
  const start = "2000-01-01T00:00Z",
    range = { start: "1999", end: "2001" };
  const p = createMemoryProvider({
    datasetId: "t",
    version: "1",
    events: [
      ...Array.from({ length: 30 }, (_, i) => ({
        id: String(i),
        title: "tie " + i,
        time: { start: i % 2 ? start : "2000-01-01T01:00+01:00" },
      })),
      { id: "day", title: "day", time: { start: "2000-01-01" } },
      { id: "span", title: "span", time: range },
    ],
  });
  const remote: EventProvider = {
    ...p,
    getPage: async (q) => structuredClone(await p.getPage(structuredClone(q))),
  };
  expect(await p.getViewport({ range, maxItems: 3 })).toMatchObject({
    value: [{ kind: "event" }, { kind: "group", count: 30 }, { kind: "event" }],
  });
  const q = { exactStart: start, limit: 7 };
  let cursor: string | undefined;
  const ids: string[] = [];
  do {
    const page = await remote.getPage({ ...q, cursor });
    if (!page.ok) throw Error(page.code);
    ids.push(...page.value.events.map((e) => e.id));
    cursor = page.value.nextCursor;
    if (cursor)
      expect(await p.getPage({ ...q, cursor, filters: { search: "tie" } })).toMatchObject({
        code: "stale-cursor",
      });
  } while (cursor);
  expect(ids).toEqual(Array.from({ length: 30 }, (_, i) => String(i)).sort());
  expect(await p.getViewport({ range, maxItems: 2, filters: { search: "tie 29" } })).toMatchObject({
    value: [{ kind: "event" }],
  });
});

test("distinct millisecond groups stay separate and cursors cannot switch instants", async () => {
  const times = ["2000-01-01T00:00:00.001Z", "2000-01-01T00:00:00.002Z"];
  const range = { start: "1900", end: "2100" };
  const p = createMemoryProvider({
    datasetId: "t",
    version: "1",
    events: times.flatMap((start) =>
      ["a", "b"].map((title) => ({ id: title + start, title, time: { start } })),
    ),
  });
  expect(await p.getViewport({ range, maxItems: 2 })).toMatchObject({
    value: times.map((start) => ({ kind: "group", start, count: 2 })),
  });
  const first = await p.getPage({ exactStart: times[0], limit: 1 });
  if (!first.ok) throw Error();
  expect(
    await p.getPage({ exactStart: times[1], limit: 1, cursor: first.value.nextCursor }),
  ).toMatchObject({ code: "stale-cursor" });
  expect(await p.getPage({ exactStart: times[0], limit: 1 }, AbortSignal.abort())).toMatchObject({
    code: "aborted",
  });
});

test("exact-start pages honor the viewport when only some durations still cross it", async () => {
  const start = "1900-01-01T00:00Z";
  const range = { start: "1950", end: "1960" };
  const provider = createMemoryProvider({
    datasetId: "spans",
    version: "1",
    events: ["1940", "1955", "1970"].map((end) => ({ id: end, title: end, time: { start, end } })),
  });
  expect(await provider.getViewport({ range, maxItems: 1 })).toMatchObject({
    value: [{ kind: "group", count: 2 }],
  });
  expect(await provider.getPage({ range, exactStart: start, limit: 10 })).toMatchObject({
    value: { events: [{ id: "1955" }, { id: "1970" }] },
  });
});

test("a mixed density bin preserves singleton, exact group and reserved event counts", async () => {
  const range = { start: "1900", end: "2000" };
  const start = "1920-01-01T00:00Z";
  const provider = createMemoryProvider({
    datasetId: "mixed",
    version: "1",
    bounds: range,
    events: ["1910", start, start, "1930-01-01T00:00Z", "1930-01-01T00:00Z", "1940"].map(
      (date, i) => ({ id: String(i), title: "Event " + i, time: { start: date } }),
    ),
  });
  const viewport = await provider.getViewport({ range, maxItems: 3 });
  expect(viewport).toMatchObject({
    ok: true,
    value: [
      { kind: "event", event: { id: "0" } },
      { kind: "group", count: 2, start: "1920-01-01T00:00:00.000Z" },
      { kind: "cluster", count: 3 },
    ],
  });
  for (const exactStart of [undefined, start]) {
    const ids: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await provider.getPage({ range, exactStart, limit: 1, cursor });
      if (!page.ok) throw Error(page.code);
      ids.push(...page.value.events.map((e) => e.id));
      cursor = page.value.nextCursor;
    } while (cursor);
    expect(ids).toEqual(exactStart ? ["1", "2"] : ["0", "1", "2", "3", "4", "5"]);
  }
});
