import { prominence } from "./src/prominence.js";
import { expect, it } from "vitest";
import {
  createMemoryProvider,
  formatInstant,
  type DisclosureProvider,
  type DisclosureItem,
  type Importance,
  type ProviderResult,
  type TimelineEvent,
} from "./src/index.js";

const base = { datasetId: "log", version: "1" };
const provenance = {
  datasetId: "log",
  datasetVersion: "1",
  engine: "manual",
  engineVersion: "1",
  rubricVersion: "1",
};
function point(id: string, t: number, importance?: Importance): TimelineEvent {
  return {
    id,
    title: id,
    time: { start: formatInstant(BigInt(t)) },
    scores: importance && { eventId: id, importance, provenance },
  };
}
const events = [
  point("A", 0),
  point("B", 100, 5),
  point("C", 110, 3),
  point("D", 125, 4),
  point("E", 132),
  point("F", 134),
  point("G", 160, 5),
  point("H", 230),
];
const policy = { version: "test", separations: [50n, 20n, 10n, 0n] };
const prepare = (rows: TimelineEvent[]) =>
  createMemoryProvider({ ...base, events: rows }).prepareDisclosure(policy);
async function read<T>(result: ProviderResult<T>) {
  const r = await result;
  if (!r.ok) throw new Error(r.code);
  return r.value;
}

async function traverse(
  source: DisclosureProvider,
  level: number,
  limit: number,
  fromEnd: boolean,
) {
  let cursor: string | undefined;
  const result: DisclosureItem[] = [];
  do {
    const page = await read(source.getDisclosurePage({ level, limit, cursor, fromEnd }));
    expect(page.items.length).toBeLessThanOrEqual(limit);
    if (fromEnd) result.unshift(...page.items);
    else result.push(...page.items);
    cursor = fromEnd ? page.previousCursor : page.nextCursor;
  } while (cursor);
  return Promise.all(
    result.map(async (item) => {
      if (item.kind === "event") return item.event.id;
      const ids: string[] = [];
      let cursor: string | undefined;
      do {
        const page = await read(source.getMembers({ level, key: item.key, limit, cursor }));
        ids.push(...page.items.map((e) => e.id));
        cursor = page.nextCursor;
      } while (cursor);
      expect(ids).toHaveLength(item.count);
      return "[" + ids.join("") + "]";
    }),
  );
}

it("matches A–H across storage order, traversal direction and page boundaries", async () => {
  const local = prepare(events);
  const server = prepare(events.toReversed());
  expect(events.map((e) => local.minimumLevel(e.id))).toEqual([0, 0, 2, 1, 3, 3, 0, 0]);
  const remote: DisclosureProvider = {
    levelCount: server.levelCount,
    async getDisclosurePage(q) {
      return JSON.parse(JSON.stringify(await server.getDisclosurePage(q)));
    },
    async getMembers(q) {
      return JSON.parse(JSON.stringify(await server.getMembers(q)));
    },
  };
  for (const [level, expected] of [
    "A B [CDEF] G H",
    "A B [C] D [EF] G H",
    "A B C D [EF] G H",
    "A B C D E F G H",
  ].entries()) {
    for (const limit of [1, 2, 5])
      for (const source of [local, remote])
        for (const reverse of [false, true])
          expect(await traverse(source, level, limit, reverse)).toEqual(expected.split(" "));
  }
});

it("agrees with pairwise greedy selection on sparse, dense and uniform sequences", () => {
  for (const spacing of [1, 7, 50]) {
    const rows = Array.from({ length: 500 }, (_, i) =>
      point(String(i), i * spacing - 300, (1 + ((i * 37) % 5)) as Importance),
    );
    const stream = prepare(rows.toReversed());
    const winners = new Map<number, number>();
    const order = rows
      .map((_, i) => i)
      .sort((a, b) => rows[b]!.scores!.importance! - rows[a]!.scores!.importance!);
    for (const [level, d] of policy.separations.entries())
      for (const i of order) {
        if (
          !winners.has(i) &&
          [...winners.keys()].every((j) => Math.abs(j - i) * spacing >= Number(d))
        )
          winners.set(i, level);
      }
    expect(rows.map((e) => stream.minimumLevel(e.id))).toEqual(rows.map((_, i) => winners.get(i)));
  }
});

it("keeps exact starts together across uncertain ties and uses the strongest member", async () => {
  const rows = [
    point("a", 0),
    { ...point("b", 0), time: { start: { value: formatInstant(0n), approximate: true } } },
    point("c", 0, 5),
    point("d", 1, 4),
    { ...point("e", 0), time: { start: "1970" } },
  ];
  const stream = prepare(rows);
  expect(stream.items(0)).toMatchObject([
    { kind: "group", count: 2 },
    { kind: "cluster", count: 3, uncertainCoverage: true },
  ]);
  expect(await traverse(stream, 3, 1, false)).toEqual(["[ac]", "b", "e", "d"]);
  expect(stream.minimumLevel("c")).toEqual(stream.minimumLevel("a"));
});

it("uses actual member intersections, retaining whole runs and stable identity", async () => {
  const rows = [
    { ...point("a", 0), time: { start: formatInstant(0n), end: formatInstant(200n) } },
    point("b", 10, 5),
    point("c", 15),
    point("d", 25),
    point("e", 30, 5),
  ];
  const stream = prepare(rows);
  const range = (start: number, end: number) => ({
    start: formatInstant(BigInt(start)),
    end: formatInstant(BigInt(end)),
  });
  const select = async (a: number, b: number) =>
    (await read(stream.getDisclosurePage({ level: 0, limit: 20, range: range(a, b) }))).items;
  expect(await select(20, 21)).toEqual([stream.items(0)[0]]);
  expect(await select(15, 16)).toMatchObject([
    { kind: "cluster", count: 1 },
    { kind: "cluster", count: 3 },
  ]);
  expect(await select(15, 16)).toEqual(await select(25, 26));
  expect(await traverse(stream, 0, 1, true)).toEqual(["[a]", "b", "[cde]"]);
});

it("honors overrides, weights and scoring compatibility without modifying scores", () => {
  const first = point("first", 0, 4);
  const second = point("second", 1, 1);
  const scores = { ...second.scores!, override: { importance: 5 as const, rationale: "reviewed" } };
  const provider = createMemoryProvider({ ...base, events: [first, { ...second, scores }] });
  expect(provider.prepareDisclosure(policy).minimumLevel("second")).toBe(0);
  expect(
    provider.prepareDisclosure({ ...policy, weights: { importance: 0 } }).minimumLevel("first"),
  ).toBe(0);
  const fallback = provider.prepareDisclosure({ ...policy, scoring: { rubricVersion: "2" } });
  expect(fallback.incompatibleScores).toEqual([
    { id: "first", reason: "rubric" },
    { id: "second", reason: "rubric" },
  ]);
  const context = provider.prepareDisclosure({
    ...policy,
    scoring: { rubricVersion: "1", contextId: "new" },
  });
  expect(context.incompatibleScores[0]?.reason).toBe("context");
  expect(fallback.minimumLevel("first")).toBe(0);
  expect(fallback.items(3)[1]).toMatchObject({ event: { scores } });
});

it("scopes cursors, permits retries and rejects invalid requests", async () => {
  const stream = prepare(events);
  const q = { level: 0, limit: 1 };
  const first = await read(stream.getDisclosurePage(q));
  const next = { ...q, cursor: first.nextCursor };
  expect(await read(stream.getDisclosurePage(next))).toEqual(
    await read(stream.getDisclosurePage(next)),
  );
  for (const request of [
    stream.getDisclosurePage({ ...next, level: 1 }),
    stream.getDisclosurePage({ ...next, range: { start: "1969", end: "1971" } }),
    prepare(events).getDisclosurePage(next),
    stream.getMembers({ ...next, key: first.items[0]!.key }),
  ])
    expect(await request).toMatchObject({ ok: false, code: "stale-cursor" });
  expect(await stream.getDisclosurePage({ ...q, limit: 0 })).toMatchObject({
    code: "invalid-query",
  });
  expect(await stream.getDisclosurePage(q, new AbortController().signal)).toMatchObject({
    ok: true,
  });
  expect(await stream.getDisclosurePage(q, AbortSignal.abort())).toMatchObject({ code: "aborted" });
  expect(await stream.getMembers({ ...q, key: "unknown" })).toMatchObject({ code: "not-found" });
  const empty = createMemoryProvider({
    ...base,
    bounds: { start: "1900", end: "2000" },
    events: [],
  });
  expect(empty.prepareDisclosure(policy).items(0)).toEqual([]);
  for (const separations of [[], [1n], [1n, 2n, 0n], [0n, 0n]])
    expect(() => empty.prepareDisclosure({ ...policy, separations })).toThrow();
});

it("keeps complete runs across cache eviction and reverse member paging", async () => {
  const stream = prepare(events);
  const key = stream.items(0)[2]!.key;
  const q = { key, level: 0, limit: 2 };
  const last = await read(stream.getMembers({ ...q, fromEnd: true }));
  expect(last.items.map((e) => e.id)).toEqual(["E", "F"]);
  stream.items(3);
  const first = await read(stream.getMembers({ ...q, cursor: last.previousCursor }));
  expect(first.items.map((e) => e.id)).toEqual(["C", "D"]);
  expect(stream.items(0)[2]!.key).toEqual(key);
  const filtered = { ...q, filters: { search: "C" } };
  expect(await stream.getMembers(filtered)).toMatchObject({ code: "invalid-query" });
});

it("lets a late high-priority start suppress earlier neighbors but preserves a sparse tail", async () => {
  const rows = [
    point("a", 0),
    point("b", 0),
    { ...point("c", 0), time: { start: "1970" } },
    point("d", 1, 5),
    point("e", 1000),
  ];
  const stream = prepare(rows);
  expect(await traverse(stream, 0, 1, false)).toEqual(["[abc]", "d", "e"]);
  expect(await traverse(stream, 3, 1, true)).toEqual(["[ab]", "c", "d", "e"]);
});

it("validates a custom order and supplies grouped candidates with weighted priorities", () => {
  const provider = createMemoryProvider({
    ...base,
    events: [point("x", 0, 1), point("y", 0, 5), point("z", 10)],
  });
  const stream = provider.prepareDisclosure({
    version: "test",
    weights: { importance: 2 },
    order(points) {
      expect(points).toEqual([
        { start: 0n, priority: 2 },
        { start: 10n, priority: 0 },
      ]);
      return [1, 0];
    },
  });
  expect(stream.itemsAt(1)).toMatchObject([
    { kind: "cluster", count: 2 },
    { kind: "event", event: { id: "z" } },
  ]);
  expect(stream.itemsAt(2)[0]).toMatchObject({ kind: "group", count: 2 });
  for (const order of [[0], [-1, 0], [0, 0.1], [0, 2], [1, 1]])
    expect(() => provider.prepareDisclosure({ version: "invalid", order: () => order })).toThrow();
});

it("pages arbitrary rank cutoffs without reranking or accepting stale cursors", async () => {
  const provider = createMemoryProvider({
    ...base,
    events: Array.from({ length: 100 }, (_, i) => point(String(i), i)),
  });
  let calls = 0;
  const stream = provider.prepareDisclosure({
    version: "test",
    order(points) {
      calls++;
      return Array.from(points.keys()).reverse();
    },
  });
  expect(stream.thresholds).toEqual([10, 20, 40, 80, 100]);
  expect(stream.itemsAt(57).filter((i) => i.kind === "event")).toHaveLength(57);
  expect(stream.itemsAt(0)).toMatchObject([{ kind: "cluster", count: 100 }]);
  const q = { threshold: 57, limit: 1 };
  const page = await read(stream.getDisclosurePage(q));
  expect(page.items[0]).toMatchObject({ kind: "cluster", count: 43 });
  const key = page.items[0]!.key;
  expect((await read(stream.getMembers({ ...q, key }))).items[0]!.id).toBe("0");
  expect(await stream.getMembers({ ...q, key, threshold: 58 })).toMatchObject({
    code: "not-found",
  });
  expect(
    await stream.getDisclosurePage({ ...q, threshold: 58, cursor: page.nextCursor }),
  ).toMatchObject({ code: "stale-cursor" });
  expect(
    (await read(stream.getDisclosurePage({ ...q, cursor: page.nextCursor }))).items[0],
  ).toMatchObject({ event: { id: "43" } });
  for (const threshold of [-1, 0.5, 101, Infinity])
    expect(await stream.getDisclosurePage({ ...q, threshold })).toMatchObject({
      code: "invalid-query",
    });
  expect(calls).toBe(1);
});

it("orders prominence by exact millisecond distances across deep time", () => {
  const gap = 10n ** 16n;
  expect(
    prominence([
      { start: 0n, priority: 0.5 },
      { start: gap, priority: 1 },
      { start: 2n * gap + 1n, priority: 0 },
    ]),
  ).toEqual([1, 2, 0]);
});

it("finds the nearest qualifying neighbor on either side through near ties", () => {
  const points = [1, 0.98, 0.95, 0.92, 0.8, 0.83, 0.87, 0.86, 0.91].map((priority, i) => ({
    priority,
    start: BigInt(i * i),
  }));
  for (const gap of [0, 0.025, 0.05, 0.1, 0.5]) {
    const expected = points
      .map(({ priority, start }, i) => {
        let distance = 1000n;
        for (const other of points) {
          if (other.priority <= priority || other.priority < priority + gap) continue;
          const delta = other.start > start ? other.start - start : start - other.start;
          if (delta < distance) distance = delta;
        }
        return { distance, priority, i };
      })
      .sort((a, b) => Number(b.distance - a.distance) || b.priority - a.priority)
      .map((p) => p.i);
    expect(prominence(points, gap)).toEqual(expected);
    if (gap === 0.05) expect(prominence(points)).toEqual(expected);
  }
});

it("keeps the original equal-priority suppression at zero only", () => {
  const points = [0n, 1n, 2n, 100n].map((start) => ({ start, priority: 1 }));
  expect(prominence(points, 0)).toEqual([2, 3, 0, 1]);
  expect(prominence(points)).toEqual([2, 0, 3, 1]);
});

it("rejects invalid or inapplicable prominence gaps", () => {
  const provider = createMemoryProvider({ ...base, events });
  for (const policy of [
    { minimumPriorityGap: -1 },
    { minimumPriorityGap: Infinity },
    { minimumPriorityGap: NaN },
    { minimumPriorityGap: 0, order: () => [] },
    { minimumPriorityGap: 0.05, separations: [0n] },
  ]) {
    expect(() => provider.prepareDisclosure({ version: "test", ...policy })).toThrow(RangeError);
  }
});
