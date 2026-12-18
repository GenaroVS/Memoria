import type { EventTime, TimeRange, TimeValue } from "./time.js";
import type { EventScores } from "./scores.js";

export type EventId = string;
export interface TimelineContext {
  readonly title: string;
  readonly description?: string;
}

export interface Snapshot {
  readonly datasetId: string;
  readonly version: string;
  readonly context?: TimelineContext;
  /** Full extent, independent of the focus window. */
  readonly bounds: TimeRange;
}

export interface EventSummary {
  readonly id: EventId;
  readonly title: string;
  readonly time: EventTime;
  readonly summary?: string;
  readonly categories?: readonly string[];
  readonly tags?: readonly string[];
  readonly entities?: readonly string[];
  readonly scores?: EventScores;
}

export interface Citation {
  readonly url: string;
  readonly title?: string;
}

export interface TimelineEvent extends EventSummary {
  readonly significance?: string;
  readonly citations?: readonly Citation[];
  readonly observations?: readonly {
    source: string;
    metric: string;
    value: number;
    observedAt: TimeValue;
  }[];
  readonly metadata?: Readonly<Record<string, unknown>>;
}

/** Static input. Bounds can be derived once when omitted. */
export interface EventDataset extends Omit<Snapshot, "bounds"> {
  readonly bounds?: TimeRange;
  readonly events: readonly TimelineEvent[];
}

export interface ValidationIssue {
  readonly code:
    | "invalid-event"
    | "duplicate-id"
    | "invalid-time"
    | "invalid-score"
    | "invalid-dataset";
  readonly path: readonly (number | string)[];
  readonly message: string;
}

/** A null dataset indicates a fatal envelope error. Retain valid events on per-row failures. */
export type ValidateDataset = (input: unknown) => {
  readonly dataset: EventDataset | null;
  readonly issues: readonly ValidationIssue[];
};
