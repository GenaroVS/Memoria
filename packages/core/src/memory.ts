import { viewport } from "./viewport.js";
import type { EventDataset, TimelineEvent, ValidationIssue } from "./events.js";
import type { EventProvider, ProviderError, Filters, Overview } from "./provider.js";
import { normalizeRange, formatInstant, type Interval, type NormalizedTime } from "./temporal.js";
import { validateWithTimes } from "./validation.js";

// Valibot copies declared fields. Metadata is opaque and may still reference caller-owned objects.
function copyMetadata(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(copyMetadata);
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, copyMetadata(child)]),
  );
}
function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

function validQuery(limit: number, filters?: Filters) {
  return (
    Number.isSafeInteger(limit) &&
    limit > 0 &&
    (filters === undefined ||
      (!!filters &&
        typeof filters === "object" &&
        (filters.search === undefined || typeof filters.search === "string") &&
        [filters.categories, filters.tags].every(
          (values) =>
            values === undefined ||
            (Array.isArray(values) && values.every((v) => typeof v === "string")),
        )))
  );
}
function readRange(value: Parameters<typeof normalizeRange>[0]) {
  try {
    return normalizeRange(value);
  } catch {
    return undefined;
  }
}

function failure(code: ProviderError, message: string = code) {
  return { ok: false, code, message } as const;
}
function success<T>(value: T) {
  return { ok: true, value } as const;
}

function filterIndex(rows: Entry[]) {
  const categories = new Map<string, Set<number>>();
  const tags = new Map<string, Set<number>>();
  function add(index: Map<string, Set<number>>, values: readonly string[] = [], i: number) {
    for (const value of values) {
      if (!index.has(value)) index.set(value, new Set());
      index.get(value)!.add(i);
    }
  }
  const text = rows.map(({ event: e }, i) => {
    add(categories, e.categories, i);
    add(tags, e.tags, i);
    return [e.title, e.summary, ...(e.entities ?? []), ...(e.categories ?? []), ...(e.tags ?? [])]
      .join("\n")
      .toLowerCase();
  });
  function group(index: Map<string, Set<number>>, keys: string[]) {
    const sets: Set<number>[] = [];
    let size = 0;
    for (const key of keys) {
      const set = index.get(key);
      if (set) {
        sets.push(set);
        size += set.size;
      }
    }
    return { sets, size };
  }
  function compile(filters?: Filters) {
    const search = filters?.search?.trim().toLowerCase() ?? "";
    const cats = [...new Set(filters?.categories)].sort();
    const labels = [...new Set(filters?.tags)].sort();
    const matches = (i: number) =>
      (!cats.length || cats.some((c) => categories.get(c)?.has(i))) &&
      (!labels.length || labels.some((t) => tags.get(t)?.has(i))) &&
      (!search || text[i]!.includes(search));
    // Only build a union on an overview cache miss. Summed sizes estimate
    // the work before deduplication; matches checks the other dimension.
    function candidates() {
      if (!cats.length && !labels.length) return undefined;
      const byCategory = cats.length ? group(categories, cats) : undefined;
      const byTag = labels.length ? group(tags, labels) : undefined;
      const { sets } =
        byCategory && (!byTag || byCategory.size <= byTag.size) ? byCategory : byTag!;
      if (sets.length === 1) return sets[0]!;
      const union = new Set<number>();
      for (const set of sets) for (const i of set) union.add(i);
      return union;
    }
    return { matches, candidates, key: [search, cats, labels] };
  }
  return { compile, categories: [...categories.keys()].sort(), tags: [...tags.keys()].sort() };
}

interface Entry extends Interval {
  event: TimelineEvent;
}

// An implicit balanced tree over chronological rows. Each subtree stores
// its latest end so an offscreen start can still contribute a visible span.
function index(rows: Entry[]) {
  const ends: bigint[] = [];
  function build(lo: number, hi: number): bigint {
    const mid = Math.floor((lo + hi) / 2);
    let max = rows[mid]!.end;
    if (lo < mid) {
      const left = build(lo, mid);
      if (left > max) max = left;
    }
    if (mid + 1 < hi) {
      const right = build(mid + 1, hi);
      if (right > max) max = right;
    }
    ends[mid] = max;
    return max;
  }
  const end = rows.length ? build(0, rows.length) : undefined;
  function* scan(range: Interval, from = 0, lo = 0, hi = rows.length): Generator<number> {
    if (lo >= hi || hi <= from || rows[lo]!.start >= range.end) return;
    const mid = Math.floor((lo + hi) / 2);
    if (ends[mid]! <= range.start) return;
    yield* scan(range, from, lo, mid);
    const row = rows[mid]!;
    if (mid >= from && row.start < range.end && row.end > range.start) yield mid;
    yield* scan(range, from, mid + 1, hi);
  }
  return { end, scan };
}

export function createMemoryProvider(
  input: EventDataset,
): EventProvider & { readonly issues: readonly ValidationIssue[] } {
  const times = new Map<string, NormalizedTime>();
  const { dataset, issues } = validateWithTimes(input, times);
  if (!dataset) throw new TypeError(issues[0]?.message);
  const { events: validated, bounds, ...identity } = dataset;
  const events = validated.map((event) =>
    freeze(
      event.metadata
        ? { ...event, metadata: copyMetadata(event.metadata) as Record<string, unknown> }
        : event,
    ),
  );
  const byId = new Map(events.map((e) => [e.id, e]));
  const rows = events
    .map((event) => ({ event, ...times.get(event.id)! }))
    .sort((a, b) =>
      a.start === b.start ? (a.event.id < b.event.id ? -1 : 1) : a.start < b.start ? -1 : 1,
    );
  const tree = index(rows);
  const filters = filterIndex(rows);
  if (!bounds && tree.end === undefined)
    throw new RangeError("An empty snapshot needs explicit bounds");
  const snapshot = {
    ...identity,
    bounds: bounds ?? { start: formatInstant(rows[0]!.start), end: formatInstant(tree.end!) },
  };
  freeze(snapshot);
  const full = normalizeRange(snapshot.bounds);
  const cache = new Map<string, Overview>();
  return {
    snapshot,
    issues,
    async getEvent(id, signal) {
      if (signal?.aborted) return failure("aborted");
      const event = byId.get(id);
      return event ? success(event) : failure("not-found");
    },
    async getPage(query, signal) {
      if (signal?.aborted) return failure("aborted");
      if (!validQuery(query?.limit, query?.filters)) return failure("invalid-query");
      const range =
        query.range === undefined
          ? { start: rows[0]?.start ?? full.start, end: tree.end ?? full.end }
          : readRange(query.range);
      if (!range) return failure("invalid-query");
      const { matches, key } = filters.compile(query.filters);
      const scope = JSON.stringify([
        identity.datasetId,
        identity.version,
        String(range.start),
        String(range.end),
        key,
      ]);
      let from = 0;
      if (query.cursor !== undefined) {
        if (typeof query.cursor !== "string") return failure("stale-cursor");
        const cut = query.cursor.indexOf(":");
        from = Number(query.cursor.slice(0, cut));
        if (
          !Number.isSafeInteger(from) ||
          from <= 0 ||
          from >= rows.length ||
          query.cursor !== from + ":" + scope
        )
          return failure("stale-cursor");
      }
      const events: TimelineEvent[] = [];
      for (const i of tree.scan(range, from)) {
        if (!matches(i)) continue;
        if (events.length === query.limit) return success({ events, nextCursor: i + ":" + scope });
        events.push(rows[i]!.event);
      }
      return success({ events });
    },
    async getViewport(query, signal) {
      if (signal?.aborted) return failure("aborted");
      if (!validQuery(query?.maxItems, query?.filters)) return failure("invalid-query");
      const range = readRange(query.range);
      if (
        !range ||
        (query.weights !== undefined &&
          (!query.weights ||
            Object.values(query.weights).some((w) => !Number.isFinite(w) || w < 0)))
      )
        return failure("invalid-query");
      const { matches } = filters.compile(query.filters);
      const visible: Entry[] = [];
      for (const i of tree.scan(range)) if (matches(i)) visible.push(rows[i]!);
      return success(viewport(visible, range, query.maxItems, query.weights));
    },
    async getOverview(query, signal) {
      if (signal?.aborted) return failure("aborted");
      if (!validQuery(query?.maxBuckets, query?.filters)) return failure("invalid-query");
      const { matches, candidates, key } = filters.compile(query.filters);
      const width = full.end - full.start;
      const size = Math.min(query.maxBuckets, 4096, Number(width));
      const cacheKey = JSON.stringify([size, key]);
      const cached = cache.get(cacheKey);
      if (cached) return success(cached);
      // Each intersecting interval adds two changes regardless of how many buckets it spans.
      const n = BigInt(size);
      const bucket = (ms: bigint) => Number(((ms - full.start) * n) / width);
      const delta = new Int32Array(size + 1);
      for (const i of candidates() ?? tree.scan(full)) {
        const { start, end } = rows[i]!;
        if (start >= full.end || end <= full.start || !matches(i)) continue;
        const first = start <= full.start ? 0 : bucket(start);
        const after = end >= full.end ? size : bucket(end - 1n) + 1;
        delta[first] = delta[first]! + 1;
        delta[after] = delta[after]! - 1;
      }
      const boundary = (i: number) => formatInstant(full.start + (BigInt(i) * width + n - 1n) / n);
      let count = 0,
        start = boundary(0);
      const buckets = Array.from({ length: size }, (_, i) => {
        count += delta[i]!;
        const range = { start, end: boundary(i + 1) };
        start = range.end;
        return { range, count };
      });
      const overview = { buckets, categories: filters.categories, tags: filters.tags };
      if (cache.size >= 4) cache.delete(cache.keys().next().value!);
      cache.set(cacheKey, freeze(overview));
      return success(overview);
    },
  };
}
