# Continuous timeline migration

[Decision 0002](../adr/0002-continuous-navigation.md) defines the target. The [glossary](../../GLOSSARY.md) defines the terms. Keep the current viewer available while proving the interaction in the playground.

## Shipped foundation

- [PR #40](https://github.com/GenaroVS/Memoria/pull/40) isolates bounded composition behind the existing placement API. Keep the optimizer for fixed frames.
- [PR #41](https://github.com/GenaroVS/Memoria/pull/41) and [PR #42](https://github.com/GenaroVS/Memoria/pull/42) deliver the continuous playground, camera, verified gap handling, live brush dates, focal zoom and link restoration. Keep the proportional overview and native scrolling.
- The continuous prototype prepares the complete point fixture by disclosure rank. It reserves card spacing after selection and restores the rank threshold alongside the camera. The default renderer continues to use bounded queries.

## Implementation sequence

[ADR 0003](../adr/0003-event-disclosure.md) adopts event-based eligibility. The [core implementation](semantic-disclosure.md) covers preparation, representation and bidirectional delivery with an in-memory provider and simulated remote pages. The playground exercises geometry and navigation for a vertical point log. Production remote integration, custom geometry and large-surface testing remain open.

| Stage | Work and exit criteria |
| --- | --- |
| 1. Preparation | Compare local prominence and progressive selection on sparse, crowded and unscored fixtures. Assign one rank per candidate under [ADR 0004](../adr/0004-disclosure-rank.md). Verify nesting, stable ties and exact groups. |
| 2. Representation | Derive eligible events, groups and clusters in chronological order. Reproduce the A–H example at every level. Keep raw scores intact. |
| 3. Delivery | Verify bounded bidirectional traversal using the in-memory provider first, then remote parity. Preserve crossing durations and complete counts. Test cancellation, backward paging, retries and eviction. |
| 4. Geometry | Replace pixel-based membership in the playground. Measure custom cards, badges, breaks, ticks and duration lanes. Resolve collisions without reselecting events. Test both orientations and narrow screens. |
| 5. Navigation | Connect discrete semantic zoom, arbitrary brush selection and saved thresholds to the camera. Keep geometric scale available for projection. Verify anchor stability, cluster traversal and return navigation. |
| 6. Integration | Replenish bounded data and layout buffers, rebase large surfaces and retain focus. Verify keyboard, touch, slow providers, failures and the overview before switching the default viewer. |

Filter-dependent disclosure policy is deferred. Preserve existing query isolation and filtering throughout.

## Release checks

Measure layout calls, provider queries, scoring calls, frame times, DOM size and memory on uniform, sparse, dense and mixed histories. Aim for zero full layouts, queries or scoring calls inside an already prepared buffer, at most one CSS pixel of anchor drift, bounded memory and smooth 60 Hz interaction on representative devices. Record hardware and workloads with results. Compare repeated visits in both directions. A prototype pass alone does not establish production performance.

Defer workers, alternate drawing backends, predictive fetching and a materialized hierarchy until profiling or a concrete consumer warrants them.
