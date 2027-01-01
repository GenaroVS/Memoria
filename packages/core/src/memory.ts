import * as v from "valibot";
import { prepareDisclosure, type DisclosurePolicy, type PreparedDisclosure } from "./disclosure.js";
import { viewport } from "./viewport.js";
import type { EventDataset, TimelineEvent, ValidationIssue } from "./events.js";
import type { EventProvider, ProviderError, Filters, Overview } from "./provider.js";
import {
  chronological,
  exact,
  extent,
  normalizeRange,
  formatInstant,
  type Interval,
  type NormalizedTime,
} from "./temporal.js";
import { validateWithTimes } from "./validation.js";

// Valibot copies declared fields. Metadata is opaque and may still reference caller-owned objects.
function copyMetadata(value: unknown): unknown {
  if (!value || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(copyMetadata);
  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, copyMetadata(child)]),
  );
}
export function freeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

const strings = v.optional(v.array(v.string()));
const queryFilters = v.optional(
  v.object({ search: v.optional(v.string()), categories: strings, tags: strings }),
);
function validQuery(limit: number, filters?: Filters) {
  return Number.isSafeInteger(limit) && limit > 0 && v.is(queryFilters, filters);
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

function filterIndex(rows: Pick<Entry, "event">[]) {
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
  function postings(index: Map<string, Set<number>>, keys: string[]) {
    const sets = keys.map((key) => index.get(key)).filter((set) => set !== undefined);
    return { sets, size: keys.length ? sets.reduce((n, set) => n + set.size, 0) : Infinity };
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
      const a = postings(categories, cats);
      const b = postings(tags, labels);
      const { sets, size } = a.size <= b.size ? a : b;
      if (size === Infinity) return;
      if (sets.length === 1) return sets[0]!;
      const union = new Set<number>();
      for (const set of sets) for (const i of set) union.add(i);
      return union;
    }
    return {
      matches,
      candidates,
      active: !!(search || cats.length || labels.length),
      key: [search, cats, labels],
    };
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
  // Return false from the visitor to stop at the next page boundary.
  function visit(
    range: Interval,
    accept: (i: number) => boolean,
    from = 0,
    lo = 0,
    hi = rows.length,
  ): boolean {
    if (lo >= hi || hi <= from || rows[lo]!.start >= range.end) return true;
    const mid = Math.floor((lo + hi) / 2);
    if (ends[mid]! <= range.start) return true;
    if (!visit(range, accept, from, lo, mid)) return false;
    const row = rows[mid]!;
    if (mid >= from && row.start < range.end && row.end > range.start && !accept(mid)) return false;
    return visit(range, accept, from, mid + 1, hi);
  }
  return { end, visit };
}

function endpoints(rows: Entry[]) {
  const ends = rows.map((r) => r.end).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  function countBefore(before: (index: number) => boolean) {
    let left = 0,
      right = rows.length;
    while (left < right) {
      const mid = Math.floor((left + right) / 2);
      if (before(mid)) left = mid + 1;
      else right = mid;
    }
    return left;
  }
  // Count starts before hi minus ends at or before lo.
  return (lo: bigint, hi: bigint) =>
    countBefore((i) => rows[i]!.start < hi) - countBefore((i) => ends[i]! <= lo);
}

export function createMemoryProvider(input: EventDataset): EventProvider & {
  readonly issues: readonly ValidationIssue[];
  prepareDisclosure(policy: DisclosurePolicy): PreparedDisclosure;
} {
  return prepareMemory(input).provider;
}

export function prepareMemory(input: EventDataset) {
  const times = new Map<string, NormalizedTime>();
  const { dataset, issues } = validateWithTimes(input, times);
  if (!dataset) throw new TypeError(issues[0]?.message);
  const { events: validated, bounds, ...identity } = dataset;
  const singletons = new Map<string, readonly string[]>();
  function compact(values: readonly string[]) {
    if (values.length !== 1) return values.slice();
    const value = values[0]!;
    let shared = singletons.get(value);
    if (!shared) {
      shared = Object.freeze([value]);
      singletons.set(value, shared);
    }
    return shared;
  }
  const byId = new Map<string, TimelineEvent>();
  const rows = validated
    .map((event) => {
      const copy = { ...event };
      if (event.categories) copy.categories = compact(event.categories);
      if (event.tags) copy.tags = compact(event.tags);
      if (event.metadata) copy.metadata = copyMetadata(event.metadata) as Record<string, unknown>;
      byId.set(event.id, freeze(copy));
      const { start, end } = times.get(event.id)!;
      return { event: copy, start, end };
    })
    .sort(chronological);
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
  const countAll = endpoints(rows);
  const cache = new Map<string, Overview>();
  const provider: ReturnType<typeof createMemoryProvider> = {
    snapshot,
    completeCoverage: true,
    prepareDisclosure: (policy) => prepareDisclosure(rows, tree.visit, policy),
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
      let instant: bigint | undefined;
      if (query.exactStart !== undefined) {
        try {
          if (typeof query.exactStart !== "string" || !exact(query.exactStart))
            return failure("invalid-query");
          instant = extent(query.exactStart).start;
        } catch {
          return failure("invalid-query");
        }
      }
      const { matches, key } = filters.compile(query.filters);
      const scope = JSON.stringify([
        identity.datasetId,
        identity.version,
        String(range.start),
        String(range.end),
        instant?.toString(),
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
      let nextCursor: string | undefined;
      tree.visit(
        instant === undefined ? range : { start: instant, end: instant + 1n },
        (i) => {
          if (
            instant !== undefined &&
            (rows[i]!.start !== instant ||
              !exact(rows[i]!.event.time.start) ||
              rows[i]!.end <= range.start ||
              instant >= range.end)
          )
            return true;
          if (!matches(i)) return true;
          if (events.length === query.limit) {
            nextCursor = i + ":" + scope;
            return false;
          }
          events.push(rows[i]!.event);
          return true;
        },
        from,
      );
      return success(nextCursor ? { events, nextCursor } : { events });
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
      return success(
        viewport(
          rows,
          (accept) =>
            tree.visit(range, (i) => {
              if (matches(i)) accept(i);
              return true;
            }),
          range,
          query.maxItems,
          query.weights,
        ),
      );
    },
    async getOverview(query, signal) {
      if (signal?.aborted) return failure("aborted");
      if (!validQuery(query?.maxBuckets, query?.filters)) return failure("invalid-query");
      const { matches, candidates, key, active } = filters.compile(query.filters);
      const width = full.end - full.start;
      const size = Math.min(query.maxBuckets, 4096, Number(width));
      const cacheKey = JSON.stringify([size, key]);
      const cached = cache.get(cacheKey);
      if (cached) return success(cached);
      const n = BigInt(size);
      // Each matching interval increments a contiguous run of buckets.
      const delta = new Int32Array(size + 1);
      if (active) {
        const bucket = (ms: bigint) => Number(((ms - full.start) * n) / width);
        for (const i of candidates() ?? rows.keys()) {
          const { start, end } = rows[i]!;
          if (start >= full.end || end <= full.start || !matches(i)) continue;
          const first = start <= full.start ? 0 : bucket(start);
          const after = end >= full.end ? size : bucket(end - 1n) + 1;
          delta[first]!++;
          delta[after]!--;
        }
      }
      let total = 0;
      let lo = full.start,
        start = formatInstant(lo);
      const buckets = Array.from({ length: size }, (_, i) => {
        const hi = full.start + (BigInt(i + 1) * width + n - 1n) / n;
        const range = { start, end: formatInstant(hi) };
        total += delta[i]!;
        const bucket = { range, count: active ? total : countAll(lo, hi) };
        lo = hi;
        start = range.end;
        return bucket;
      });
      const overview = { buckets, categories: filters.categories, tags: filters.tags };
      if (cache.size >= 4) cache.delete(cache.keys().next().value!);
      cache.set(cacheKey, freeze(overview));
      return success(overview);
    },
  };
  return { provider, lookup: (id: string) => byId.get(id) };
}

export function matchesFilters(event: TimelineEvent, filters: Filters) {
  return filterIndex([{ event }]).compile(filters).matches(0);
}
