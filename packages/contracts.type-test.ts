import type {
  BadgeText,
  TimelineEvent,
  EventDataset,
  EventProvider,
  EventTime,
  Importance,
  ProviderResult,
  TimeRange,
  TimelineController,
  ViewportItem,
} from "@memoria/core";
import type { MemoriaProps } from "@memoria/renderer/react";
import type { ScoringOptions } from "@memoria/scoring";

const range = { start: "2026-03-01", end: "2026-04-01" } satisfies TimeRange;
const history = {
  datasetId: "releases",
  version: "1",
  context: { title: "Software releases" },
  events: [
    {
      id: "announcement",
      title: "Announcement",
      time: { start: { earliest: "2026-03-01", latest: "2026-03-04" } },
    },
    {
      id: "beta",
      title: "Beta",
      time: { start: { value: "2026-02", approximate: true }, end: "2026-03-14" },
    },
    {
      id: "launch",
      title: "Launch",
      time: { start: "2026-03-15T09:00:00-07:00" },
      categories: ["release"],
    },
  ],
} as const satisfies EventDataset;

export const local = {
  payload: history,
  settings: {
    orientation: "auto",
    verticalPlacement: "both",
    scoring: { weights: { importance: 0.5 } },
  },
  renderEvent: (event) => event.title,
} satisfies MemoriaProps;

export function remote(
  provider: EventProvider,
  controller: TimelineController,
  signal: AbortSignal,
) {
  const props: MemoriaProps = { ...local, payload: provider };
  const navigation = controller.dispatch({ type: "brush", range });
  if (!navigation.ok) return navigation.code;
  const { state } = navigation;
  const result: ProviderResult<readonly ViewportItem[]> = provider.getViewport(
    { range: state.range, maxItems: 25 },
    signal,
  );
  return { props, result, page: provider.getPage({ limit: 50 }, signal) };
}

export const deterministic: ScoringOptions = { strategy: "deterministic" };
// @ts-expect-error An event needs a start.
export const undated: EventTime = { end: "2026" };
// @ts-expect-error A bounded uncertain date needs both bounds.
export const unknownEnd: EventTime = { start: { earliest: "2026" } };
// @ts-expect-error An importance rating must be in the rubric.
export const badRating: Importance = 6;
// @ts-expect-error Semantic scoring requires a classifier.
export const badScoring: ScoringOptions = { strategy: "full", context: history.context };
// @ts-expect-error A viewport cluster cannot stand in for an event.
export const badItem: ViewportItem = { kind: "event", count: 5, range };
// @ts-expect-error A provider needs bounded query operations.
export const badProvider: EventProvider = {
  snapshot: { datasetId: "empty", version: "1", bounds: range },
};

// @ts-expect-error Choose a single value or a bounded date.
export const ambiguous: EventTime = { start: { value: "2026", earliest: "2025", latest: "2027" } };
export const ancient: EventTime = {
  start: { value: "-2500000", approximate: true, precision: "million-years" },
};
export const unrated: TimelineEvent = { id: "u", title: "Untitled", time: { start: "0000" } };
export const zeroInfluence: TimelineEvent = {
  ...unrated,
  scores: {
    eventId: "u",
    influence: 0,
    provenance: {
      datasetId: "releases",
      datasetVersion: "1",
      engine: "fixture",
      engineVersion: "1",
      rubricVersion: "1",
    },
  },
};

export function badgeTarget(badge: BadgeText) {
  if (badge.action === "zoom") return badge.target satisfies TimeRange;
  if (badge.action === "list") return badge.target satisfies undefined;
  return badge.start satisfies string;
}
