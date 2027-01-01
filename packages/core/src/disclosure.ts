import { prominence } from "./prominence.js";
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
  /** Return chronological indices in disclosure order. Defaults to local prominence. */
  readonly order?: (candidates: readonly DisclosureCandidate[]) => readonly number[];
  /** Minimum weighted priority difference for prominence. Zero restores the legacy tie rule. */
  readonly minimumPriorityGap?: number;
  /** @deprecated Compatibility with pre-rank snapshots only. */
  readonly separations?: readonly bigint[];
  readonly weights?: RankingWeights;
  readonly scoring?: { readonly rubricVersion: string; readonly contextId?: string };
}

export interface DisclosureCandidate {
  readonly start: bigint;
  readonly priority: number;
}

/** Zoom presets can change without reranking the snapshot. */
export function disclosureSteps(count: number, initial = 10) {
  if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(initial) || initial < 1)
    throw new RangeError("Invalid candidate count");
  const steps: number[] = [];
  for (let n = initial; n < count; n *= 2) steps.push(n);
  steps.push(count);
  return steps;
}

export type DisclosureItem = ViewportItem & { readonly key: string };
export interface DisclosurePage<T> {
  readonly items: readonly T[];
  readonly nextCursor?: string;
  readonly previousCursor?: string;
}
type Page = (
  | { readonly level: number; readonly threshold?: never }
  | { readonly threshold: number; readonly level?: never }
) & {
  readonly limit: number;
  readonly cursor?: string;
  /** Start at the last page. Subsequent cursors encode direction. */
  readonly fromEnd?: boolean;
};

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
  readonly thresholds: readonly number[];
  readonly candidateCount: number;
  /** Chronological candidate starts and their one-based disclosure ranks. */
  readonly candidates: readonly { readonly start: bigint; readonly rank: number }[];
  disclosureRank(id: string): number | undefined;
  itemsAt(threshold: number): readonly DisclosureItem[];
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
  rank: number;
}

function legacyThresholds(candidates: Candidate[], separations: readonly bigint[]) {
  const thresholds: number[] = [];
  let count = 0;
  const order = candidates
    .slice()
    .sort((a, b) => b.priority - a.priority || a.indices[0]! - b.indices[0]!);
  const origin = candidates[0]?.start ?? 0n;
  for (const distance of separations) {
    if (!distance || count === candidates.length) {
      if (!distance) for (const c of order) if (!c.rank) c.rank = ++count;
      thresholds.push(count);
      continue;
    }
    // At most one admitted start per cell. Check actual distances across both edges.
    const occupied = new Map<bigint, bigint>();
    const cell = (t: bigint) => (t - origin) / distance;
    for (const c of candidates) if (c.rank) occupied.set(cell(c.start), c.start);
    for (const c of order) {
      if (c.rank) continue;
      const i = cell(c.start);
      const left = occupied.get(i - 1n),
        right = occupied.get(i + 1n);
      if (
        occupied.has(i) ||
        (left !== undefined && c.start - left < distance) ||
        (right !== undefined && right - c.start < distance)
      )
        continue;
      c.rank = ++count;
      occupied.set(i, c.start);
    }
    thresholds.push(count);
  }
  return thresholds;
}

function assign(candidates: Candidate[], policy: DisclosurePolicy) {
  if (policy.separations) return legacyThresholds(candidates, policy.separations);
  const order = policy.order
    ? policy.order(candidates.map(({ start, priority }) => ({ start, priority })))
    : prominence(candidates, policy.minimumPriorityGap);
  if (order.length !== candidates.length) throw new RangeError("Missing disclosure ranks");
  for (const [i, index] of order.entries()) {
    const c = candidates[index];
    if (!Number.isInteger(index) || !c || c.rank) throw new RangeError("Invalid disclosure order");
    c.rank = i + 1;
  }
  return disclosureSteps(candidates.length);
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
  policy: DisclosurePolicy,
): PreparedDisclosure {
  const { weights = {}, scoring } = policy;
  const separations = policy.separations ?? [0n];
  if (
    !policy.version.trim() ||
    (policy.minimumPriorityGap !== undefined &&
      (!Number.isFinite(policy.minimumPriorityGap) ||
        policy.minimumPriorityGap < 0 ||
        policy.order !== undefined ||
        policy.separations !== undefined)) ||
    (policy.separations !== undefined && policy.order !== undefined) ||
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
      candidate = { start, indices: [], priority: 0, rank: 0 };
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
  const thresholds = Object.freeze(assign(candidates, policy));
  const levelCount = thresholds.length;

  // Cursors and member handles expire with the in-memory preparation.
  const instance = JSON.stringify([policy.version, Math.random().toString(36).slice(2)]);
  function represent(threshold: number) {
    const members: number[][] = [];
    let run: number[] | undefined;
    for (const candidate of candidates) {
      if (candidate.rank <= threshold) {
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
      const key = [instance, threshold, index].join("/");
      const first = rows[indices[0]!]!;
      const hidden = byId.get(first.event.id)!.rank > threshold;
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
    return { threshold, members, owner, items: Object.freeze(items) };
  }
  let cached: ReturnType<typeof represent> | undefined;
  function at(threshold: number) {
    if (!Number.isInteger(threshold) || threshold < 0 || threshold > candidates.length) return;
    if (cached?.threshold !== threshold) cached = represent(threshold);
    return cached;
  }
  function requested(query: Page) {
    if (!query) return;
    if (query.threshold !== undefined)
      return query.level === undefined ? at(query.threshold) : undefined;
    if (!Number.isInteger(query.level)) return;
    return at(thresholds[query.level] ?? -1);
  }
  let selection: { scope: string; indices: number[] } | undefined;
  return {
    levelCount,
    thresholds,
    candidateCount: candidates.length,
    candidates: Object.freeze(candidates.map(({ start, rank }) => Object.freeze({ start, rank }))),
    disclosureRank: (id) => byId.get(id)?.rank,
    itemsAt(threshold) {
      const view = at(threshold);
      if (!view) throw new RangeError("Invalid disclosure threshold");
      return view.items;
    },
    incompatibleScores: Object.freeze(incompatibleScores),
    minimumLevel(id) {
      const rank = byId.get(id)?.rank;
      return rank === undefined ? undefined : thresholds.findIndex((t) => t >= rank);
    },
    items(level) {
      const view = Number.isInteger(level) ? at(thresholds[level] ?? -1) : undefined;
      if (!view) throw new RangeError("Invalid semantic level");
      return view.items;
    },
    async getDisclosurePage(query, signal) {
      if (signal?.aborted) return failure("aborted");
      const view = requested(query);
      if (!view) return failure("invalid-query");
      const scope = instance + "/" + view.threshold;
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
      const view = requested(query);
      if (!view || typeof query.key !== "string") return failure("invalid-query");
      const index = Number(query.key.split("/").at(-1));
      if (view.items[index]?.key !== query.key) return failure("not-found");
      const indices = view.members[index]!;
      return paginate(query, query.key, indices.length, (i) => rows[indices[i]!]!.event);
    },
  };
}
