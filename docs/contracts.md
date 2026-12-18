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
| `getViewport` | At most `maxItems` individual summaries and clusters combined. Counts exclude individually displayed events. |
| `getEvent` | One full record by stable ID |
| `getPage` | Ungrouped records ordered by time and ID, with an optional continuation cursor |

All four operations accept an optional cancellation signal. Use the same filters and interval rules across local and remote reads. A page cursor is valid only for its original snapshot and query. Dispatching a navigation action returns the logical state immediately or a structured rejection. A later provider failure appears in the data status.

## Scoring

The renderer consumes scores through core. The optional scoring package defines the classifier and preparation contracts. Pass explicit context for full or selective scoring. When a dataset also declares context, use the same context for scoring. Validate the event ID, snapshot identity, rubric, and context before reusing scores.

Importance uses 1–5. The other signals use a proposed 0–1 scale. Omitted values mean unknown. A measured zero remains a valid signal. An override preserves the proposed importance. Changing ranking weights reuses prepared scores. A dependency budget limits the work per event and the stop reason records how complete the evidence is.
