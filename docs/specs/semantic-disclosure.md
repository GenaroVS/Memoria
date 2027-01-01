# Semantic disclosure for continuous timelines

**Status** Implemented in core and the continuous point-log playground under [ADR 0004](../adr/0004-disclosure-rank.md). The [contract guide](../contracts.md) describes today's API. See the [glossary](../../GLOSSARY.md) for terminology.

## 1. Prepare eligibility once per context

Use the authorized dataset snapshot, its version, scoring context and rubric, ranking weights and disclosure policy version to identify a preparation. Prepare a one-based rank for every candidate. Derive minimum levels from zoom presets. The finest level accounts for every event, including all group members.

- Reuse compatible dataset-wide scores, overrides and provenance. Compute priority using the configured ranking weights. Preserve the established unscored fallback. Never call Jev during navigation.
- Estimate local density from chronological neighbors. Keep temporal distances independent of projected pixels, page sizes, frame dimensions and viewport position.
- Use normalized chronological order with stable event ID ties. Preserve source precision and uncertainty. Use the same rules in memory and near remote data.
- Invalidate affected preparation when its inputs change. Never mix contexts in a traversal. Give a changed algorithm or parameters a new policy version.
- Keep current filtering behavior during migration. Whether filtered populations inherit levels or require separate preparation is deferred. Always scope delivery and cursors to the authorized query.

## 2. Select a chronological subsequence

At threshold T a candidate qualifies when `disclosureRank <= T`. An eligible event stays eligible at every finer level. Its position in chronological order is independent of score. Changing a card from expanded to compact cannot change eligibility.

Keep an exact-start group together. Derive one rank for the group and assign it to every member. Preserve the full count, shared instant and member access. A rounded date or an uncertain occurrence does not establish simultaneity.

A cluster represents one maximal consecutive run of undisclosed events between eligible anchors, including leading and trailing runs. With no eligible anchor, summarize the whole nonempty stream. Preserve singleton runs and count underlying records exactly once. A run can contain a group. A revealed anchor splits a run without losing or duplicating members. A cluster's time coverage alone cannot identify its members when durations overlap.

For example, assume distinct starts and the following ranks and example thresholds of 4, 5, 6 and 8.

| Event | A | B | C | D | E | F | G | H |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Rank | 3 | 1 | 6 | 5 | 7 | 8 | 2 | 4 |
| Minimum level | 0 | 0 | 2 | 1 | 3 | 3 | 0 | 0 |

| Level | Ordered representation |
| --- | --- |
| 0 | A, B, [C D E F], G, H |
| 1 | A, B, [C], D, [E F], G, H |
| 2 | A, B, C, D, [E F], G, H |
| 3 | A, B, C, D, E, F, G, H |

Brackets denote clusters. Each row accounts for eight records. An isolated low-priority A can qualify at level zero while a higher-priority C near B and D waits until level two.

## 3. Prepare an order

Both methods use normalized starts, group by maximum member priority and emit items chronologically. Preserve interval ends for intersection queries.

- **Local prominence** finds the nearest start on either side whose weighted priority reaches the candidate’s priority plus `minimumPriorityGap` (default 0.05). Scan in both directions, binary searching each monotonic stack for the closest qualifying neighbor. A closer near-tie stays available for weaker candidates. Rank by decreasing distance, treating no qualifying neighbor as infinite distance. Break ties by descending priority, then deterministic dispersed index order. At zero, use the original strict ordering, including dispersed tie-breaking during the scans. Time is O(n log n) and auxiliary space O(n).
- **Progressive selection** starts with the strongest candidate. Each iteration maximizes `(1 + priority) × log(1 + distance / scale)` where distance is to the closest revealed candidate. Scale is the upper median positive gap, falling back to one millisecond. Equal utilities prefer earlier candidates. Time is O(n²) and auxiliary space O(n).

The gap only affects preparation. Several candidates within the gap of the maximum can win together, even within one short interval. All records remain reachable. The [benchmark](../disclosure-benchmark.md) records limitations of both methods. Probes of fixed or adaptive minimum separation are retired from the comparison.

## 4. Deliver bounded pages

Use a stable cursor over the prepared representation. Scope it to the snapshot, preparation, rank threshold and query. Support earlier and later traversal. A page size of one must still deliver one complete representation, including a complete count for a group or cluster. Use summaries and paginated member access instead of embedding every record.

- Resolve the neighboring eligible anchors or equivalent aggregate metadata across page boundaries before emitting a cluster. A storage page ending halfway through C–F at level zero still yields a single count of four.
- Account for durations intersecting the visible range even when they start earlier. Deduplicate by stable identity when joining overlapping requests. Keep chronological membership separate from interval intersection.
- Reject stale cursors and ignore superseded responses. Assembling pages forward or backward must yield the same items and counts as a single traversal.
- Preserve the existing chronological list, exact-start member pages and individual detail paths. Evaluate an additive provider capability before changing public interfaces. Raw pages alone cannot establish complete disclosure or empty coverage. Fall back to existing bounded browsing when preparation is unavailable.

## 5. Navigate and lay out

Scroll at a fixed threshold. The zoom buttons move to adjacent presets around the focal instant. Brush to the greatest threshold whose projection fits both boundaries. Preserve the threshold and camera in saved station links. The compact comparison reserves 40 pixels at either end and can summarize the entire stream at threshold zero. The station fixture uses its full-history camera as the broadest fit.

Layout determines card detail, spacing and collision avoidance after eligibility is known. Permit extra length in dense runs. Cap verified empty distances with explicit annotations and keep the overview proportional. Hidden events, uncertainty and crossing durations must never become false empty gaps. Replenish buffers without reselection or movement of already visible anchors.

## 6. Verification gates

| Check | Required result |
| --- | --- |
| Run the A–H fixture with page sizes 1, 2 and 5 in both directions | Identical ordered rows and counts. No split clusters. |
| Add a high-priority candidate on a later storage page | The prepared result matches single-pass input regardless of page boundaries. |
| Scroll away and back, evict buffered content and change frame size | Membership at a fixed level stays stable. Repeated geometry at equal settings stays within the migration plan's drift tolerance. |
| Zoom in and back, then restore a saved view | Eligibility is nested. The previous level, order and focal date return. |
| Mix exact groups, uncertain starts, crossing durations and missing scores | All records remain reachable. No false simultaneity, double counting or false breaks. |
| Compare indexed memory and remote delivery with retries and stale responses | Identical results for a fixed context. No full-history client fetch or scoring calls during navigation. |
