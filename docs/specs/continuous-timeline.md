# Continuous timeline migration

[Decision 0002](../adr/0002-continuous-navigation.md) defines the target. The [glossary](../../GLOSSARY.md) defines the terms. Keep the current viewer available while proving the interaction in the playground.

## First working milestone

1. Isolate the interval composer and its card packing algorithm. Preserve the existing placement contract and run the layout, gap, badge and viewer suites. Track mixed-size gap eligibility separately from extraction.
2. Build a vertical prototype on a bounded static fixture. Prepare geometry outside the screen. Render a moving window of nearby items with native scrolling. Keep the composer out of this path.
3. Show compact and expanded cards, interactive simultaneous groups, selectable events and labeled breaks. A brush fits both boundaries. The first scroll must continue past the selection without changing scale or switching views.
4. Verify the geometry before and after a round trip, including a gap and an offscreen group. Instrument layout work and check that scrolling through prepared content performs no packing, scoring or provider requests. Record a browser example.

## Production work after the prototype

| Stage | Work and exit criteria |
| --- | --- |
| Camera | Integrate position, focal zoom, brush, resize, boundary clamping and link restoration with the controller. Test subsecond, BCE and distant dates with precise temporal arithmetic. |
| Scale | Project and invert proportional and adaptive segments. Verify monotonicity, complete gap evidence and stable positions across region seams. Preserve a linear overview. |
| Data | Cover both indexed local data and bounded remote providers. Cache by version, filters and scoring context. Cancel obsolete requests, deduplicate overlaps, retain crossing durations and evict distant regions. |
| Representation | Use stable neighborhoods at each zoom level. Preserve group counts, cluster traversal, source precision and unscored fallback. Check parity across providers. |
| Geometry | Measure custom cards, badges, breaks, tick labels and duration lanes. Test both orientations, one and two sides, narrow screens and uncertain intervals. Compare density against the composer. |
| Scrolling | Replenish buffers and rebase large surfaces without moving the visible anchor. Exercise reversal, keyboard, touch, focus, slow providers and failures. |
| Integration | Connect overview, selection and focal zoom to the same camera. Verify brush then scroll, keyboard navigation, deep links and details before switching the default. |

## Release checks

Measure layout calls, provider queries, scoring calls, frame times, DOM size and memory on uniform, sparse, dense and mixed histories. Aim for zero full layouts, queries or scoring calls inside an already prepared buffer, at most one CSS pixel of anchor drift, bounded memory and smooth 60 Hz interaction on representative devices. Record hardware and workloads with results. Compare repeated visits in both directions. A prototype pass alone does not establish production performance.

Defer workers, alternate drawing backends, predictive fetching and a materialized hierarchy until profiling or a concrete consumer warrants them.
