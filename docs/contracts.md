# Memoria contracts

The public API is at the type-design stage. The [type checks](../packages/contracts.type-test.ts) exercise static and remote inputs. Run `pnpm typecheck` to check the examples and expected compiler failures.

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

Treat incoming data as unknown. The validator contract returns a dataset with usable rows and path-specific issues, or a null dataset for an invalid envelope. Require nonempty IDs unique within the snapshot, nonempty titles, valid dates, and ordered bounds. A malformed score leaves the event available without that score. These semantic checks require a runtime validator. The current type tests cover structural constraints only.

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
