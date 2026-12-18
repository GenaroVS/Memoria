import type { EventId } from "./events.js";
import type { Filters, ProviderError } from "./provider.js";
import type { TimeRange, TimeValue } from "./time.js";

export interface TimelineState {
  readonly range: TimeRange;
  readonly filters: Filters;
  readonly selectedId: EventId | null;
  readonly scrollAnchor: TimeValue;
  readonly data:
    | { readonly status: "ready" | "loading" }
    | { readonly status: "error"; readonly code: ProviderError };
}

export type NavigationAction =
  | { readonly type: "brush"; readonly range: TimeRange }
  | { readonly type: "filter"; readonly filters: Filters }
  | { readonly type: "scroll"; readonly date: TimeValue }
  | { readonly type: "select"; readonly id: EventId | null }
  | { readonly type: "reset" };

export type NavigationResult =
  | { readonly ok: true; readonly state: TimelineState }
  | { readonly ok: false; readonly code: "invalid-range" | "unknown-event" | "filtered-out" };

export interface TimelineController {
  getState(): TimelineState;
  /** Commits logical state immediately. Remote data may still be loading. */
  dispatch(action: NavigationAction): NavigationResult;
}
