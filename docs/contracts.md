# Memoria contracts

Core exports runtime helpers alongside the TypeScript contracts. The [type checks](../packages/contracts.type-test.ts) exercise static and remote inputs. Run `pnpm typecheck` to check the examples and expected compiler failures.

## Smallest useful input

```ts
import type { MemoriaProps } from "@memoria/renderer/react";

const props = {
  payload: {
    datasetId: "releases",
    version: "1",
    events: [
      { id: "announcement", title: "Announcement", time: { start: "2026-03" } },
      {
        id: "beta",
        title: "Beta period",
        time: { start: "2026-03-15", end: "2026-04-15" },
      },
    ],
  },
  settings: { orientation: "auto", verticalPlacement: "both" },
} satisfies MemoriaProps;
```

The same props accept an `EventProvider` as the payload. A custom event renderer receives the lightweight summary so it works before remote details arrive. Memoria owns layout and navigation. The React ref exposes the core controller.

## Layout and rendering

Mount `Memoria` from `@memoria/renderer/react` with the props above. Set the container's `--memoria-height` and `--memoria-card-width` CSS properties to change the default 640px detail height and 240px card width. The renderer measures both versions of each returned card. Keep `renderEvent(event, detail, dates)` pure and include the title and dates in both `compact` and `expanded` output. Expansion can add summaries and categories. The controller ref accepts brush, filter, select, scroll and reset actions. Drag across the overview or use the two keyboard sliders to brush.

For a headless layout, reuse the provider and controller for the lifetime of the snapshot.

```ts
import { createTimelineController, measure, place, type EventProvider } from "@memoria/core";

export function timeline(provider: EventProvider) {
  const controller = createTimelineController(provider);
  async function layout(width: number, height: number) {
    const compact = { width: 240, height: 44 };
    const frame = measure({ width, height, compact });
    if (!frame) return null;
    const { range, filters } = controller.getState();
    const response = await provider.getViewport({ range, filters, maxItems: frame.maxItems });
    if (!response.ok) throw new Error(response.message);
    return place({
      frame, range, items: response.value,
      complete: provider.completeCoverage === true,
    });
  }
  return { controller, layout };
}
```

The frame uses CSS pixels. Automatic orientation switches to horizontal at 720px. The default 72px axis strip leaves room for ticks, badges and duration brackets. A 350 × 640 container with a 12px gap holds 11 compact cards on the right. Supply measured `sizes` and `badges` in provider order, and `ticks` with dates and dimensions. Use the same ranking weights for both passes. Pass the previous visible IDs in `previous` to settle equal priorities. Leaders allow displacement by one card length. Layout maximizes compact count before spending space on expansions.

Call `tickCandidates(range)` for the resolution and up to five UTC dates with display text. Measure the labels and supply their sizes and dates to `place`, which removes ticks that conflict with other marks.

Use `scale.project` with normalized bigint milliseconds and `scale.invert` with axis pixels. The overview uses `createScale(bounds, length)` independently. Set `spacing` to `proportional` to disable breaks. Only declare `completeCoverage: true` when every matching interval is covered, including the full occupied ranges of clusters and groups. Compression requires `complete: true` in `place`. Mark aggregates containing an unbounded approximation with `uncertainCoverage: true` so grouping preserves that uncertainty. The React renderer assumes incomplete coverage unless the provider opts in.

For static payloads, `createTimelineController(dataset).provider` shares the prepared snapshot with synchronous selection validation.

Use `dates[detail]` in a custom card to match the default renderer. Existing two-argument callbacks still work. The renderer passes the same captions during measurement and display. The full source wording, including the original offset, remains available as `dates.full` and in event details.

For headless rendering, `timelineCaptions(range)` returns the same `resolution` and `ticks` as `tickCandidates(range)`, plus `eventDates(event.time)`. Compute this once per viewport before filtering ticks. Exact point timestamps adapt to the axis in UTC. For example, a compact card for `1969-07-20T16:17:40-04:00` can show `1969` on a year axis or `20:17 UTC` on a minute axis spanning a single UTC day. Calendar dates, uncertain occurrences, approximate dates and durations retain the wording of `formatEventTime`.

When a card cannot fit, its marker is the event button. Its accessible name includes the title and full time description. Click, tap, Enter or Space opens event details directly. When the card fits, it replaces the marker button in the focus order.

Layout marks expose independently clipped `startUncertainty` and `endUncertainty` pixel intervals.

## Group and cluster badges

The renderer measures minimal, compact and expanded badge variants. All show a count and a shape. Compact badges add wording. Expanded badges add the shared start for groups or interval coverage for clusters. Vertical badges use “at once” and “in range” to fit the narrower strip.

For headless layout, `timelineCaptions(range).badgeText(item, bounds)` supplies the wording, accessible label and action. Groups use `members`. Clusters use `zoom` with a clipped target or `list` when no narrower range exists. Supply the snapshot bounds when the viewport extends beyond them. Otherwise the viewport is the default. For each badge pass the minimal `width` and `height` in `badges` and optionally include `compact` and `expanded` sizes. The returned badge's `detail` identifies the chosen variant. Growth uses space left after positioning counts, breaks and ticks.

If `place` returns `retryMaxItems`, request the same viewport with that smaller budget and remeasure the returned badges before painting. Both card columns share the same badge strip.

A viewport item with `kind: "group"` has a normalized UTC `start`, filtered `count` and occupied `range`. Equal timestamps with different offsets share an anchor. Calendar dates, approximate starts and bounded uncertainty stay separate. A covering duration only joins if its exact start matches. Group priority is the maximum member priority. A rounded badge with stacked layers opens the member list.

A bracketed badge represents a density cluster. Hover, keyboard focus or tap shows the count, UTC boundaries, elapsed span and any coverage uncertainty. Escape closes the preview and returns focus to the badge. Inspection preserves the current range and selection and makes no member query. Headless clients can use `clusterCaption(item)` for the same wording. A whole-year interval from 1920 up to the start of 1930 reads “1920–1929”. The preview explicitly identifies the exclusive upper bound.

Click a cluster or press Enter or Space to zoom. On touch, tap to inspect and choose **Zoom into interval**. When the interval cannot narrow the view, the preview offers the chronological list. **Previous range** restores one range per activation and retains current filters.

Headless callers dispatch `{ type: "zoomCluster", range: cluster.range, source }` with the controller state snapshot for the current view. The controller rejects stale snapshots and invalid or unchanged targets, clips the range to the viewport and dataset, and clears selection. Dispatch `{ type: "returnRange" }` to step back. The controller returned by `createTimelineController` exposes `canReturn()`. Reset or dataset replacement clears this history.

Call `provider.getPage({ exactStart: group.start, range, filters, limit: 10, cursor })` with the same focus range, filters and snapshot. Continue with the returned `nextCursor` until absent. The instant is part of the cursor scope. Omitting `exactStart` gives the ordinary chronological scan. A provider implementing groups must support this page query.

## Dates and ranges

| Input | Meaning |
| --- | --- |
| `"2026-03"` | One occurrence known to the month |
| `{ value: "2026", approximate: true }` | Around 2026 with no invented bounds |
| `{ earliest: "2026-03-01", latest: "2026-03-05" }` | One occurrence somewhere within those dates |
| `"0000"` | 1 BCE in astronomical numbering |
| `"2026-03-15T09:00:00-07:00"` | A timestamp with an offset |

A start alone defines a point. Add an end for a duration. Each boundary carries its own precision. A calendar end includes its stated unit. A precise timestamp end is exclusive. Query windows always include the start and exclude the end. March therefore runs from March 1 to April 1. A duration crossing March remains eligible even when both boundaries fall outside March. For uncertain positions use overlap with the possible dates, retaining uncertainty in the result.

## Validation boundary

Treat incoming data as unknown. The validator contract returns a dataset with usable rows and path-specific issues, or a null dataset for an invalid envelope. Require nonempty IDs unique within the snapshot, nonempty titles, valid dates, and ordered bounds. A malformed score leaves the event available without that score. The first valid row for a duplicate ID wins. Citations must use HTTP or HTTPS. Score checks cover structure, numeric ranges, event identity, and snapshot identity. Callers still choose which scoring engines, rubric versions, and contexts they trust.

## In-memory provider

Create one provider per static snapshot. Construction validates the dataset, normalizes event times once, and builds a chronological interval index, a lookup by ID, filter indexes and searchable text. Keep metadata JSON-compatible. Returned event records are frozen.

```ts
import { createMemoryProvider, type EventDataset } from "@memoria/core";

export async function inspect(dataset: EventDataset) {
  const provider = createMemoryProvider(dataset);
  const range = { start: "2026-03", end: "2026-04" };
  const filters = { categories: ["Research"] };
  const result = await provider.getViewport({ range, filters, maxItems: 40 });
  if (!result.ok) throw new Error(result.message);
  return { items: result.value, issues: provider.issues };
}
```

Invalid rows and scores appear in `issues`. A malformed envelope throws TypeError. Supply explicit bounds for a dataset with zero valid events, otherwise construction throws RangeError. By default the overview extends from the earliest possible start through the latest event. Explicit bounds define the overview. A page query without a range traverses all valid events.

- Search matches case-insensitive substrings in titles, summaries, entities, categories and tags. Categories and tags use exact matching. Any selected value within each list qualifies. All active filters must match.
- Overview buckets count every intersecting event once per bucket. Long durations can contribute to several buckets. Available tags and categories cover the whole snapshot. Resolution is capped at 4,096 buckets and one bucket per millisecond. The provider retains the four most recent distinct overview queries in memory.
- Viewport results preserve chronological order. When crowded, occupied time bins reserve one slot each. Remaining slots promote events by weighted score with equal default weights, using the importance override when present. Ties follow chronological and then ID order. Each match contributes to one individual summary, shared anchor or cluster. Use `getEvent` for full details.
- Page through ungrouped matches by passing `nextCursor` back as `cursor` until absent. Keep the same snapshot, range and filters. The cursor contains query values and is intended for local use.
- Reads return structured errors for invalid queries, unknown IDs, stale cursors and already-aborted requests. In-memory work runs synchronously before the promise resolves.

## Running a time query

This example works in Node and browsers. Keep the original event for display and interchange. Normalize the query once and reuse normalized event intervals across queries.

```ts
import { validateDataset, normalizeEventTime, normalizeRange, intersects } from "@memoria/core";

export function marchEvents(input: unknown) {
  const { dataset, issues } = validateDataset(input);
  if (!dataset) return { events: [], issues };
  const march = normalizeRange({ start: "2026-03", end: "2026-04" });
  const events = dataset.events.filter(event =>
    intersects(normalizeEventTime(event.time), march)
  );
  return { events, issues };
}
```

The normalizers throw RangeError for invalid temporal values. Bounds are bigint milliseconds from the Unix epoch on the proleptic Gregorian calendar. Use the original JSON dates when sending events to an agent. If sending normalized bounds directly, convert each bigint to a decimal string.

Use four-digit years or signed expanded years with at least six digits. For example, 44 BCE is `-000043`. An explicit century, millennium, million-year or billion-year precision covers that many years starting at the supplied year. An approximation flag preserves the given precision. Supply earliest and latest when the uncertainty has known bounds.

Timestamps use an explicit Z or numeric offset, with optional seconds and up to three fractional digits. The offset determines the instant. An optional timeZone label is checked against the runtime's supported zones and preserved for display. Calendar-only values stay on the original calendar date.

## Remote access

Each provider instance serves one snapshot under the caller's permissions. The host supplies its identity, range and version before mounting. Refresh by supplying a new instance.

| Operation | Result |
| --- | --- |
| `getOverview` | Bounded density buckets and available filter values |
| `getViewport` | At most `maxItems` individual summaries, shared anchors and clusters combined. Counts exclude individually displayed events. |
| `getEvent` | One full record by stable ID |
| `getPage` | Ungrouped records ordered by time and ID, with an optional continuation cursor |

All four operations accept an optional cancellation signal. Use the same filters and interval rules across local and remote reads. A page cursor is valid only for its original snapshot and query. Dispatching a navigation action returns the logical state immediately or a structured rejection. A later provider failure appears in the data status.

## Scoring

The renderer consumes scores through core. The optional scoring package defines the classifier and preparation contracts. Pass explicit context for full or selective scoring. When a dataset also declares context, use the same context for scoring. Validate the event ID, snapshot identity, rubric, and context before reusing scores.

Importance uses 1–5. The other signals use a proposed 0–1 scale. Omitted values mean unknown. A measured zero remains a valid signal. An override preserves the proposed importance. Changing ranking weights reuses prepared scores. A dependency budget limits the work per event and the stop reason records how complete the evidence is.

## Timeline navigation

Run the public API example from the repository root with `pnpm --filter @memoria/core build && node apps/verification/src/navigation.ts`. It uses the Apollo fixture and requires no browser.

Pass an event dataset or an existing provider to `createTimelineController(payload)`. Initialization and reset use the full snapshot bounds (derived by the memory provider when omitted), empty filters, no selection and the range start as the scroll anchor. Brush replaces the half-open range and moves the anchor to its start. Filter replaces all filters and keeps the anchor. Both clear selection. Scroll accepts any valid timeline date and leaves the range and selection alone. Select with `id: null` clears selection.

Read the current snapshot with `getState()`. Call `subscribe(listener)` for subsequent snapshots and call the returned function to unsubscribe. A rejected dispatch leaves the snapshot unchanged. Invalid dates and empty or reversed ranges return `invalid-range`. Selection requires an event intersecting the range and matching the filters.

Static data validates IDs synchronously. With a provider, an uncached selection returns success with the tentative ID and loading status. Only `getEvent` establishes membership, since clusters may hide individual events. A missing or excluded event clears the ID and sets `selectionError` to `unknown-event` or `filtered-out`. A provider failure clears the tentative ID and reports the provider code in `data`. Retry by selecting again or resetting. Superseded requests cannot update the current snapshot.

## Semantic disclosure

Call `prepareDisclosure` once on a memory provider for each authorized snapshot and ranking context. Reuse the returned preparation across scrolling, resizing and zoom. Give changes to the ranking algorithm or parameters a new version.

```ts
const stream = createMemoryProvider(dataset).prepareDisclosure({
  version: "daily-log-v1",
  weights: { importance: 2 },
  scoring: { rubricVersion: "v1", contextId: "station" },
});

const result = await stream.getDisclosurePage({ threshold: Math.min(57, stream.candidateCount), limit: 20 });
if (result.ok) {
  for (const item of result.value.items) {
    if (item.kind === "event") console.log(item.event.title);
    else console.log(item.count, item.key);
  }
}
```

`disclosureRank(id)` returns the one-based rank or `undefined` for an unknown ID. `minimumLevel(id)` returns the first qualifying level or `undefined` for an unknown ID. A candidate competes by normalized start, even for a duration. Its full interval remains available for intersection. Exact-start groups take the maximum weighted member priority. The optional scoring constraint treats rubric or context mismatches as unscored and lists their IDs and reasons in `incompatibleScores`. Omit it only for previously vetted scores. Snapshot and event identity checks still apply. Preparation and navigation never invoke a classifier.

`DisclosureProvider` describes bounded access for an external implementation. Keep preparation near the authorized data. Use the existing `getViewport` and `getPage` paths for providers without this capability and for filtered queries.

- Request `getDisclosurePage({ threshold, limit, range?, cursor?, fromEnd? }, signal?)`. Use an integer from zero through `candidateCount`. Alternatively pass a `level` instead of a `threshold`. Levels run from zero through `levelCount - 1`. Pages are chronological in both directions. Start with `fromEnd: true` for the last page. Pass the returned `previousCursor` or `nextCursor` for subsequent requests. Keep the same preparation, resolved threshold and range. Limits can change. Cancel superseded requests and discard late responses.
- A range selects whole items by intersection with actual records. Counts and membership stay complete. Deduplicate overlapping pages by `item.key` within a preparation and level. Retrieve members with `getMembers({ threshold, key: item.key, limit, cursor? })`. Cursors are scoped to their query and expire on re-preparation. Member keys are opaque handles within the authorized snapshot.
- Only local preparations expose `itemsAt(threshold)` and `items(level)` for a complete representation. The memory provider caches one level and one range selection. See the [algorithm and examples](specs/semantic-disclosure.md).

### Ranking and zoom presets

Core defaults to local prominence. Set `minimumPriorityGap` to a finite nonnegative number of weighted priority points. The provisional default is 0.05. A priority of 1.03 cannot suppress 1.00, while 1.05 can. Zero restores the original rule including deterministic tie suppression. Changes require a fresh preparation and policy version. Custom weights change the scale of this absolute gap. Omit this option with `order` or `separations`.

A custom `order(candidates)` receives chronological normalized starts and priorities. Return a permutation of the zero-based candidate indices in revelation order. The verification package supplies the progressive reference. The deprecated `separations` option is mutually exclusive with `order` and retained for older callers and saved station links.

`thresholds` contains the default zoom stops. For example, 57 candidates give stops at 10, 20, 40 and 57. Call `disclosureSteps(stream.candidateCount, 5)` to choose a different first stop and use those values directly with `itemsAt` and threshold queries. Presets never rerank. Only the memory preparation exposes the chronological `candidates` array for local geometry measurement.

## Continuous camera

The continuous playground uses a pure camera alongside the existing navigation API. The regular viewer keeps its existing controller semantics.

```ts
import { createTimelineCamera, normalizeRange } from "@memoria/core";

const bounds = { start: "1836", end: "2028" };
const gap = normalizeRange({ start: "1886", end: "1950" });
const navigation = createTimelineCamera(bounds, [gap], 204);
const initial = navigation.fit({ start: "1876", end: "1958" }, 660, 60);
const moved = initial.scrollBy(90).zoomAt(220, 2);
const restored = navigation.restore(moved.snapshot(), 480);
```

Only supply ordered, disjoint gaps with complete evidence of empty coverage and enough space for the annotation. The third argument caps each gap in CSS pixels. Omit gaps for proportional navigation. With partial gap coverage a brush wholly inside a gap uses proportional navigation. When adjacent verified intervals cover the entire domain, the camera caps each interval independently and centers narrow selections in the remaining space. At full detail, `camera.scale.saturated` indicates that further zoom cannot increase spacing. A renderer draws a break for each entry in `camera.scale.breaks`.

An optional `minimumPixels` on each verified gap reserves space for cards up to the cap. Stretching a short gap produces no compression label. `atWidth(width, size)` sets the nominal domain width before spacing adjustments. A brush whose minimum spacing exceeds its available size cannot fit and raises a range error. The station playground checks candidate thresholds from finest to broadest and falls back to the full-history projection.

The camera measures pixels along the timeline. `fit(range, size, inset)` reveals the interval with optional padding where bounds permit. Scrolling and resizing return new cameras sharing the same scale. `scrollTo(instant, pixel)` positions a UTC millisecond instant at a viewport pixel. `resize(size)` preserves the center date and `zoomAt(pixel, factor)` preserves the focal instant, subject to the dataset edges.

Use `camera.project(instant)` and `camera.invert(pixel)` for viewport coordinates. These use integer arithmetic before converting local distances to numbers. Absolute surface coordinates from `camera.scale.project` and `camera.offset` are for bounded surfaces such as the playground. The complete point fixture uses a 168 CSS pixel cap between successive readings and at the domain edges. The overview remains proportional.

To publish a settled camera to the existing controller, dispatch `{ type: "brush", range: camera.visibleRange() }`. This uses the usual brush selection semantics. Keep intermediate pixel scrolling local to avoid repeating provider queries.

Treat snapshot strings as opaque and local to the same bounds and gap policy. Restore them with the current viewport size. Malformed tokens return `undefined`. The camera snapshot carries position and scale only. Continuous playground links also store the rank threshold. Older links reopen around the saved date at a level chosen from the former visible range. It contains no selection or event data.
