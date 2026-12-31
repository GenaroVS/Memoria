# Semantic disclosure for continuous timelines

**Status** Implemented in core and the continuous point-log playground under [ADR 0003](../adr/0003-event-disclosure.md). The [contract guide](../contracts.md) describes today's API. See the [glossary](../../GLOSSARY.md) for terminology.

## 1. Prepare eligibility once per context

Use the authorized dataset snapshot, its version, scoring context and rubric, ranking weights and disclosure policy version to identify a preparation. Store or derive a nonnegative integer minimum semantic level for every event ID within that context. Level zero is the broadest view. The finest level accounts for every event, including all group members.

- Reuse compatible dataset-wide scores, overrides and provenance. Compute priority using the configured ranking weights. Preserve the established unscored fallback. Never call Jev during navigation.
- Estimate local density from chronological neighbors. Keep temporal distances independent of projected pixels, page sizes, frame dimensions and viewport position.
- Use normalized chronological order with stable event ID ties. Preserve source precision and uncertainty. Use the same rules in memory and near remote data.
- Invalidate affected preparation when its inputs change. Never mix contexts in a traversal. Give a changed algorithm or parameters a new policy version.
- Keep current filtering behavior during migration. Whether filtered populations inherit levels or require separate preparation is deferred. Always scope delivery and cursors to the authorized query.

## 2. Select a chronological subsequence

At level L an event qualifies when `minimumLevel <= L`. An eligible event stays eligible at every finer level. Its position in chronological order is independent of score. Changing a card from expanded to compact cannot change eligibility.

Keep an exact-start group together. Derive one level for the group and assign it to every member. Preserve the full count, shared instant and member access. A rounded date or an uncertain occurrence does not establish simultaneity.

A cluster represents one maximal consecutive run of undisclosed events between eligible anchors, including leading and trailing runs. With no eligible anchor, summarize the whole nonempty stream. Preserve singleton runs and count underlying records exactly once. A run can contain a group. A revealed anchor splits a run without losing or duplicating members. A cluster's time coverage alone cannot identify its members when durations overlap.

For example, assume distinct starts and the following prepared levels.

| Event | A | B | C | D | E | F | G | H |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Minimum level | 0 | 0 | 2 | 1 | 3 | 3 | 0 | 0 |

| Level | Ordered representation |
| --- | --- |
| 0 | A, B, [C D E F], G, H |
| 1 | A, B, [C], D, [E F], G, H |
| 2 | A, B, C, D, [E F], G, H |
| 3 | A, B, C, D, E, F, G, H |

Brackets denote clusters. Each row accounts for eight records. An isolated low-priority A can qualify at level zero while a higher-priority C near B and D waits until level two.

## 3. First algorithm to evaluate

Core uses importance-weighted thinning. The following deterministic reference defines the selection result.

1. Collapse identical exact starts into candidates, using the highest member priority as in the existing viewport algorithm. Order candidates by descending priority, then chronological start and stable ID.
2. Start with a minimum time separation for the broadest level. Admit a candidate if no already admitted neighbor lies closer than that separation. Record its first admitted level. Isolated candidates pass even with low scores.
3. Retain every admitted candidate. Reduce the separation and revisit the remaining candidates in the same order. Finish with zero separation so ties and unscored events remain reachable.
4. Emit the result in chronological order. Compare implementations against the reference with the same policy inputs.

The implementation sorts candidates once and indexes admitted starts by cells as wide as the current separation. Only the same cell and its two neighbors can contain a conflicting start. Actual time distances determine admission, including across cell boundaries. At exactly the threshold both starts can qualify. Preparation takes O(n log n + nL) expected time and O(n) auxiliary space for n events and L levels.

The first policy compares normalized starts for durations and uncertain dates, retains full coverage for range queries and leaves the separation schedule to the caller. Evaluate these choices against domain fixtures before selecting defaults. Evaluate sparse landmarks, dense bursts, abrupt transitions, score ties and long uniform sequences. Avoid a fixed number of winners per window. Preparation may stream across storage pages, but final eligibility must account for competitors beyond the current page.

## 4. Deliver bounded pages

Use a stable cursor over the prepared representation. Scope it to the snapshot, preparation, semantic level and query. Support earlier and later traversal. A page size of one must still deliver one complete representation, including a complete count for a group or cluster. Use summaries and paginated member access instead of embedding every record.

- Resolve the neighboring eligible anchors or equivalent aggregate metadata across page boundaries before emitting a cluster. A storage page ending halfway through C–F at level zero still yields a single count of four.
- Account for durations intersecting the visible range even when they start earlier. Deduplicate by stable identity when joining overlapping requests. Keep chronological membership separate from interval intersection.
- Reject stale cursors and ignore superseded responses. Assembling pages forward or backward must yield the same items and counts as a single traversal.
- Preserve the existing chronological list, exact-start member pages and individual detail paths. Evaluate an additive provider capability before changing public interfaces. Raw pages alone cannot establish complete disclosure or empty coverage. Fall back to existing bounded browsing when preparation is unavailable.

## 5. Navigate and lay out

Scroll at a fixed semantic level. Zoom to a finer or broader level around the focal instant. A brush chooses the finest level that can show both requested boundaries, using the coarsest representation with a fitting projection when necessary. It can reveal neighboring content. Preserve both level and camera position when restoring a continuous view.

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
