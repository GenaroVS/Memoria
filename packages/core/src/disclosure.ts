import type { TimelineEvent } from "./events.js";
import type { Cancellation, ProviderResult, ViewportItem } from "./provider.js";
import type { RankingWeights } from "./scores.js";
import type { TimeRange } from "./time.js";
import {
  exact,
  formatInstant,
  hasApproximation,
  normalizeRange,
  type Interval,
} from "./temporal.js";
import { individual, rank } from "./viewport.js";

export interface DisclosurePolicy {
  readonly version: string;
  /** Strictly decreasing minimum distances between starts, in milliseconds, ending in zero. */
  readonly separations: readonly bigint[];
  readonly weights?: RankingWeights;
  readonly scoring?: { readonly rubricVersion: string; readonly contextId?: string };
}

export interface DisclosureCandidate {
  readonly start: bigint;
  readonly priority: number;
}

/** Indices refer to chronological candidates after grouping exact starts. */
export interface DisclosureStrategy extends Omit<DisclosurePolicy, "separations"> {
  assignLevels(
    candidates: readonly DisclosureCandidate[],
    select: (distance: bigint, retained: ReadonlySet<number>) => Set<number>,
  ): readonly number[];
}

export type DisclosureItem = ViewportItem & { readonly key: string };
export interface DisclosurePage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
  readonly previousCursor?: string;
}
interface Page {
  readonly level: number;
  readonly limit: number;
  readonly cursor?: string;
  /** Start at the last page. Subsequent cursors encode direction. */
  readonly fromEnd?: boolean;
}

/** One authorized preparation. Remote implementations keep the index near the data. */
export interface DisclosureProvider {
  readonly levelCount: number;
  getDisclosurePage(
    query: Page & { readonly range?: TimeRange },
    signal?: Cancellation,
  ): ProviderResult<DisclosurePage<DisclosureItem>>;
  getMembers(
    query: Page & { readonly key: string },
    signal?: Cancellation,
  ): ProviderResult<DisclosurePage<TimelineEvent>>;
}

export interface PreparedDisclosure extends DisclosureProvider {
  minimumLevel(id: string): number | undefined;
  readonly incompatibleScores: readonly {
    readonly id: string;
    readonly reason: "rubric" | "context";
  }[];
  /** For complete local snapshots only. */
  items(level: number): readonly DisclosureItem[];
}

type Row = Interval & { event: TimelineEvent };
interface Candidate {
  start: bigint;
  indices: number[];
  priority: number;
  level: number;
}

function assign(candidates: Candidate[], policy: DisclosurePolicy | DisclosureStrategy) {
  const origin = candidates[0]?.start ?? 0n;
  let order: number[] | undefined;
  function select(distance: bigint, retained: ReadonlySet<number>) {
    if (distance < 0n) throw new RangeError("Negative separation");
    if (!distance) return new Set(candidates.keys());
    order ??= Array.from(candidates.keys()).sort(
      (a, b) => candidates[b]!.priority - candidates[a]!.priority || a - b,
    );
    const selected = new Set<number>();
    const occupied = new Map<bigint, bigint>();
    const cell = (t: bigint) => (t - origin) / distance;
    // Only adjacent cells can contain a closer start. Check actual distances at their edges.
    function admit(i: number) {
      const t = candidates[i]!.start;
      const key = cell(t);
      const left = occupied.get(key - 1n),
        right = occupied.get(key + 1n);
      if (
        occupied.has(key) ||
        (left !== undefined && t - left < distance) ||
        (right !== undefined && right - t < distance)
      )
        return false;
      occupied.set(key, t);
      selected.add(i);
      return true;
    }
    for (const i of retained)
      if (!admit(i)) throw new RangeError("Retained starts violate separation");
    for (const i of order) if (!retained.has(i)) admit(i);
    return selected;
  }
  if ("assignLevels" in policy) {
    const levels = policy.assignLevels(
      candidates.map(({ start, priority }) => ({ start, priority })),
      select,
    );
    if (levels.length !== candidates.length) throw new RangeError("Missing disclosure levels");
    let count = 1;
    for (const [i, c] of candidates.entries()) {
      const level = levels[i]!;
      if (!Number.isInteger(level) || level < 0 || level >= candidates.length)
        throw new RangeError("Invalid disclosure level");
      c.level = level;
      count = Math.max(count, level + 1);
    }
    return count;
  }
  let retained = new Set<number>();
  for (const [level, distance] of policy.separations.entries()) {
    const next = select(distance, retained);
    for (const i of next) if (!retained.has(i)) candidates[i]!.level = level;
    retained = next;
    if (next.size === candidates.length) break;
  }
  return policy.separations.length;
}

function failure(code: "invalid-query" | "aborted" | "stale-cursor" | "not-found") {
  return { ok: false, code, message: code } as const;
}

function paginate<T>(query: Page, scope: string, count: number, read: (i: number) => T) {
  const { cursor, limit, fromEnd } = query;
  if (
    ("filters" in query && query.filters !== undefined) ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    (fromEnd !== undefined && typeof fromEnd !== "boolean")
  )
    return failure("invalid-query");
  let reverse = !!fromEnd;
  let boundary = reverse ? count : 0;
  if (cursor !== undefined) {
    if (typeof cursor !== "string" || !cursor.startsWith(scope + ":"))
      return failure("stale-cursor");
    const offset = cursor.slice(scope.length + 1);
    const n = Number(offset);
    if (!Number.isSafeInteger(n) || String(n) !== offset || !n || Math.abs(n) >= count)
      return failure("stale-cursor");
    reverse = n < 0;
    boundary = Math.abs(n);
  }
  const start = reverse ? Math.max(0, boundary - limit) : boundary;
  const end = reverse ? boundary : Math.min(count, boundary + limit);
  const items = Array.from({ length: end - start }, (_, i) => read(start + i));
  return {
    ok: true,
    value: {
      items,
      previousCursor: start ? scope + ":" + -start : undefined,
      nextCursor: end < count ? scope + ":" + end : undefined,
    },
  } as const;
}

export function prepareDisclosure(
  rows: Row[],
  visit: (range: Interval, accept: (i: number) => boolean) => boolean,
  policy: DisclosurePolicy | DisclosureStrategy,
): PreparedDisclosure {
  const { weights = {}, scoring } = policy;
  const separations = "separations" in policy ? policy.separations : [0n];
  if (
    !policy.version.trim() ||
    (scoring !== undefined && !scoring.rubricVersion.trim()) ||
    separations.at(-1) !== 0n ||
    Array.from(separations).some(
      (d, i) => typeof d !== "bigint" || (i > 0 && d >= separations[i - 1]!),
    ) ||
    Object.values(weights).some((w) => !Number.isFinite(w) || w < 0)
  )
    throw new RangeError("Invalid disclosure policy");

  const candidates: Candidate[] = [];
  const byId = new Map<string, Candidate>();
  const incompatibleScores: Array<PreparedDisclosure["incompatibleScores"][number]> = [];
  let group: Candidate | undefined;
  for (const [i, { event, start }] of rows.entries()) {
    const precise = exact(event.time.start);
    let candidate = precise && group?.start === start ? group : undefined;
    if (!candidate) {
      candidate = { start, indices: [], priority: 0, level: 0 };
      if (precise) group = candidate;
      candidates.push(candidate);
    }
    candidate.indices.push(i);
    byId.set(event.id, candidate);
    const source = event.scores?.provenance;
    if (
      source &&
      scoring &&
      (source.rubricVersion !== scoring.rubricVersion || source.contextId !== scoring.contextId)
    )
      incompatibleScores.push(
        Object.freeze({
          id: event.id,
          reason: source.rubricVersion !== scoring.rubricVersion ? "rubric" : "context",
        }),
      );
    else candidate.priority = Math.max(candidate.priority, rank(event, weights));
  }
  const levelCount = assign(candidates, policy);

  // Cursors and member handles expire with the in-memory preparation.
  const instance = JSON.stringify([policy.version, Math.random().toString(36).slice(2)]);
  function represent(level: number) {
    const members: number[][] = [];
    let run: number[] | undefined;
    for (const candidate of candidates) {
      if (candidate.level <= level) {
        run = undefined;
        members.push(candidate.indices);
      } else {
        if (!run) {
          run = [];
          members.push(run);
        }
        for (const i of candidate.indices) run.push(i);
      }
    }
    const owner = new Uint32Array(rows.length);
    const items = members.map((indices, index): DisclosureItem => {
      const key = [instance, level, index].join("/");
      const first = rows[indices[0]!]!;
      const hidden = byId.get(first.event.id)!.level > level;
      // Exact groups can straddle imprecise records with the same normalized start.
      if (hidden && indices.some((i, j) => j > 0 && i < indices[j - 1]!))
        indices.sort((a, b) => a - b);
      let end = first.end;
      let uncertain = false;
      for (const i of indices) {
        owner[i] = index;
        if (rows[i]!.end > end) end = rows[i]!.end;
        uncertain ||= hasApproximation(rows[i]!.event.time);
      }
      if (!hidden && indices.length === 1) {
        const item = individual(first.event);
        Object.freeze(item.event);
        return Object.freeze({ key, ...item });
      }
      const start = formatInstant(first.start);
      const range = Object.freeze({ start, end: formatInstant(end) });
      return Object.freeze({
        key,
        count: indices.length,
        range,
        ...(uncertain ? { uncertainCoverage: true as const } : {}),
        ...(hidden ? { kind: "cluster" as const } : { kind: "group" as const, start }),
      });
    });
    return { level, members, owner, items: Object.freeze(items) };
  }
  let cached: ReturnType<typeof represent> | undefined;
  function at(level: number) {
    if (!Number.isInteger(level) || level < 0 || level >= levelCount) return;
    if (cached?.level !== level) cached = represent(level);
    return cached;
  }
  let selection: { scope: string; indices: number[] } | undefined;
  return {
    levelCount,
    incompatibleScores: Object.freeze(incompatibleScores),
    minimumLevel: (id) => byId.get(id)?.level,
    items(level) {
      const view = at(level);
      if (!view) throw new RangeError("Invalid semantic level");
      return view.items;
    },
    async getDisclosurePage(query, signal) {
      if (signal?.aborted) return failure("aborted");
      const view = at(query?.level);
      if (!view) return failure("invalid-query");
      const scope = instance + "/" + view.level;
      if (query.range === undefined)
        return paginate(query, scope, view.items.length, (i) => view.items[i]!);
      let range: Interval;
      try {
        range = normalizeRange(query.range);
      } catch {
        return failure("invalid-query");
      }
      const key = [scope, range.start, range.end].join("/");
      if (selection?.scope !== key) {
        const matching = new Set<number>();
        visit(range, (i) => {
          matching.add(view.owner[i]!);
          return true;
        });
        selection = { scope: key, indices: [...matching].sort((a, b) => a - b) };
      }
      const { indices } = selection;
      return paginate(query, key, indices.length, (i) => view.items[indices[i]!]!);
    },
    async getMembers(query, signal) {
      if (signal?.aborted) return failure("aborted");
      const view = at(query?.level);
      if (!view || typeof query.key !== "string") return failure("invalid-query");
      const index = Number(query.key.split("/").at(-1));
      if (view.items[index]?.key !== query.key) return failure("not-found");
      const indices = view.members[index]!;
      return paginate(query, query.key, indices.length, (i) => rows[indices[i]!]!.event);
    },
  };
}
