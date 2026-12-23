import type { EventDataset, EventId, EventSummary, Snapshot, TimelineEvent } from "./events.js";
import type { RankingWeights } from "./scores.js";
import type { TimeRange } from "./time.js";

export interface Filters {
  readonly search?: string;
  readonly categories?: readonly string[];
  readonly tags?: readonly string[];
}

export interface EventQuery {
  readonly range?: TimeRange;
  readonly filters?: Filters;
}

export interface Overview {
  readonly buckets: readonly { readonly range: TimeRange; readonly count: number }[];
  readonly categories: readonly string[];
  readonly tags: readonly string[];
}

export interface ViewportQuery extends EventQuery {
  readonly range: TimeRange;
  readonly maxItems: number;
  readonly weights?: RankingWeights;
}

export type ViewportItem =
  | {
      readonly kind: "group";
      readonly uncertainCoverage?: true;
      readonly start: string;
      readonly count: number;
      readonly range: TimeRange;
    }
  | { readonly kind: "event"; readonly event: EventSummary }
  | {
      readonly kind: "cluster";
      readonly uncertainCoverage?: true;
      readonly range: TimeRange;
      readonly count: number;
    };

export interface PageQuery extends EventQuery {
  readonly exactStart?: string;
  readonly limit: number;
  readonly cursor?: string;
}

export interface EventPage {
  readonly events: readonly TimelineEvent[];
  readonly nextCursor?: string;
}

/** Structural subset of AbortSignal, usable without DOM types. */
export interface Cancellation {
  readonly aborted: boolean;
  addEventListener(type: "abort", listener: () => void): void;
  removeEventListener(type: "abort", listener: () => void): void;
}

export type ProviderError =
  | "aborted"
  | "forbidden"
  | "not-found"
  | "stale-cursor"
  | "snapshot-expired"
  | "invalid-query"
  | "unavailable";
export type ProviderResult<T> = Promise<
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly code: ProviderError; readonly message: string }
>;

/** One provider serves one authorized snapshot. A refresh supplies a new instance. */
export interface EventProvider {
  readonly snapshot: Snapshot;
  /** Every matching interval is represented by an event, group or enclosing cluster. */
  readonly completeCoverage?: boolean;
  getOverview(
    query: { readonly maxBuckets: number; readonly filters?: Filters },
    signal?: Cancellation,
  ): ProviderResult<Overview>;
  getViewport(query: ViewportQuery, signal?: Cancellation): ProviderResult<readonly ViewportItem[]>;
  getEvent(id: EventId, signal?: Cancellation): ProviderResult<TimelineEvent>;
  /** Ungrouped, chronological, stable ID tie-break. Cursors belong to a snapshot and query. */
  getPage(query: PageQuery, signal?: Cancellation): ProviderResult<EventPage>;
}

export type TimelinePayload = EventDataset | EventProvider;
