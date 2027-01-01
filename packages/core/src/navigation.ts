import { prepareMemory, matchesFilters, freeze } from "./memory.js";
import {
  formatInstant,
  normalizeRange,
  extent,
  intersects,
  normalizeEventTime,
} from "./temporal.js";
import type { EventId, TimelineEvent } from "./events.js";
import type {
  EventProvider,
  Filters,
  ProviderError,
  TimelinePayload,
  Cancellation,
} from "./provider.js";
import type { TimeRange, TimeValue } from "./time.js";

export interface TimelineState {
  readonly range: TimeRange;
  readonly filters: Filters;
  readonly selectedId: EventId | null;
  readonly selectionError?: "unknown-event" | "filtered-out";
  readonly scrollAnchor: TimeValue;
  readonly data:
    | { readonly status: "ready" | "loading" }
    | { readonly status: "error"; readonly code: ProviderError };
}

/** Intersect a cluster with both the visible window and snapshot bounds. */
export function clusterTarget(
  cluster: TimeRange,
  viewport: TimeRange,
  bounds: TimeRange,
): TimeRange | undefined {
  try {
    const view = normalizeRange(viewport);
    const limits = [view, normalizeRange(bounds), normalizeRange(cluster)];
    const start = limits.reduce((a, b) => (a > b.start ? a : b.start), view.start);
    const end = limits.reduce((a, b) => (a < b.end ? a : b.end), view.end);
    if (start >= end || (start === view.start && end === view.end)) return;
    return { start: formatInstant(start), end: formatInstant(end) };
  } catch {
    return;
  }
}

export type NavigationAction =
  | { readonly type: "zoomCluster"; readonly range: TimeRange; readonly source: TimelineState }
  | { readonly type: "returnRange" }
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
  subscribe(listener: (state: TimelineState) => void): () => void;
  /** Commits logical state immediately. Remote data may still be loading. */
  dispatch(action: NavigationAction): NavigationResult;
}

class RequestSignal implements Cancellation {
  aborted = false;
  private listeners = new Set<() => void>();
  addEventListener(_type: "abort", listener: () => void) {
    this.listeners.add(listener);
  }
  removeEventListener(_type: "abort", listener: () => void) {
    this.listeners.delete(listener);
  }
  abort() {
    this.aborted = true;
    for (const listener of this.listeners) listener();
    this.listeners.clear();
  }
}

export function createTimelineController(payload: TimelinePayload): TimelineController & {
  readonly provider: EventProvider;
  canReturn(): boolean;
  getSelectedEvent(): TimelineEvent | undefined;
} {
  const { provider, lookup } =
    "events" in payload ? prepareMemory(payload) : { provider: payload, lookup: undefined };
  const bounds = Object.freeze({ ...provider.snapshot.bounds });
  const initial: TimelineState = {
    range: bounds,
    filters: {},
    selectedId: null,
    scrollAnchor: bounds.start,
    data: { status: "ready" },
  };
  const history: TimeRange[] = [];
  let state = freeze(initial);
  const listeners = new Set<(state: TimelineState) => void>();
  const cache = new Map<EventId, TimelineEvent | null>();
  function check(event: TimelineEvent | null | undefined) {
    if (!event) return "unknown-event";
    if (
      !intersects(normalizeEventTime(event.time), normalizeRange(state.range)) ||
      !matchesFilters(event, state.filters)
    )
      return "filtered-out";
    return undefined;
  }
  let pending: RequestSignal | undefined;
  function replace(next: TimelineState) {
    pending?.abort();
    pending = undefined;
    return commit(next);
  }
  function commit(next: TimelineState): NavigationResult {
    state = freeze(next);
    for (const listener of listeners) listener(next);
    return { ok: true, state: next };
  }
  async function load(id: EventId, signal: RequestSignal) {
    let result;
    try {
      result = await provider.getEvent(id, signal);
    } catch {
      result = { ok: false, code: "unavailable" } as const;
    }
    if (signal.aborted) return;
    pending = undefined;
    if (!result.ok && result.code !== "not-found") {
      commit({ ...state, selectedId: null, data: { status: "error", code: result.code } });
      return;
    }
    const event = result.ok ? result.value : null;
    cache.set(id, event);
    const selectionError = check(event);
    commit({
      ...state,
      selectedId: selectionError ? null : id,
      selectionError,
      data: { status: "ready" },
    });
  }
  return {
    provider,
    getState: () => state,
    canReturn: () => history.length > 0,
    getSelectedEvent: () =>
      state.selectedId === null || state.data.status !== "ready"
        ? undefined
        : (lookup?.(state.selectedId) ?? cache.get(state.selectedId) ?? undefined),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch(action) {
      try {
        if (action.type === "brush") normalizeRange(action.range);
        if (action.type === "scroll") extent(action.date);
      } catch {
        return { ok: false, code: "invalid-range" };
      }
      const cleared: TimelineState = {
        range: state.range,
        filters: state.filters,
        scrollAnchor: state.scrollAnchor,
        selectedId: null,
        data: { status: "ready" },
      };
      switch (action.type) {
        case "zoomCluster": {
          const range = clusterTarget(action.range, state.range, bounds);
          if (!range || action.source !== state) return { ok: false, code: "invalid-range" };
          history.push(state.range);
          return replace({ ...cleared, range, scrollAnchor: range.start });
        }
        case "returnRange": {
          const range = history.pop();
          if (!range) return { ok: false, code: "invalid-range" };
          return replace({ ...cleared, range, scrollAnchor: range.start });
        }
        case "brush":
          return replace({
            ...cleared,
            range: { ...action.range },
            scrollAnchor: action.range.start,
          });
        case "filter": {
          const filters = { ...action.filters };
          if (filters.categories) filters.categories = [...filters.categories];
          if (filters.tags) filters.tags = [...filters.tags];
          return replace({ ...cleared, filters });
        }
        case "scroll":
          return commit({ ...state, scrollAnchor: action.date });
        case "select": {
          const { id } = action;
          if (id === null) return replace(cleared);
          if (lookup || cache.has(id)) {
            const code = check(lookup ? lookup(id) : cache.get(id));
            if (code) return { ok: false, code };
            return replace({ ...cleared, selectedId: id });
          }
          pending?.abort();
          const signal = new RequestSignal();
          pending = signal;
          const result = commit({ ...cleared, selectedId: id, data: { status: "loading" } });
          if (!signal.aborted) void load(id, signal);
          return result;
        }
        case "reset":
          history.length = 0;
          return replace(initial);
      }
    },
  };
}
