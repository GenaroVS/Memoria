# 0003. Prepare semantic eligibility for each event

**Status** Accepted for implementation. Refines [continuous navigation](0002-continuous-navigation.md) and preserves [item presentation](0001-timeline-disclosure.md).

## Context

A reader scrolling toward a dense period should be able to finish reading the event already on screen. Ranking the current viewport or its buffer can remove that event as soon as stronger candidates arrive. Fixed ranking regions would stabilize membership but introduce arbitrary cutoffs, boundary reconciliation and a capacity decision for each region.

## Decision

Prepare a minimum semantic level for each event under a versioned ranking context. Dataset-wide scoring supplies significance. Local density determines how selective disclosure must be, and weighted ranking determines priority among competing events. An isolated event can appear earlier than a higher-scoring event in a crowded sequence. Preserve the original scores and source times.

At semantic level L, include every event whose minimum level is at most L. Each deeper level adds to the same chronological stream. Expose exact-start groups as units and summarize consecutive undisclosed events as clusters. The hierarchy follows from eligibility. Providers may choose indexes, partitions or materialized results internally. Memoria requires no region identifiers, fixed regional capacities or stored parent and sibling links.

Scrolling traverses the current level. Zoom changes semantic detail in discrete steps. Brushing can target arbitrary dates. The camera projects time and preserves the focal date. Layout uses the resulting stream to determine the length of the scrollable surface. A layout buffer and a data buffer are transient implementation details.

Memoria defines selection and traversal semantics. Consumers control storage and execution. Prepare locally for static data and near the data for external providers. A page limit bounds delivery. Changing it must leave eligibility, ordering and cluster membership intact.

## Consequences

Stable membership allows incremental rendering and reverse traversal. Preserving visible positions still requires stable geometry when buffers change. Preparation adds storage or computation per ranking context. Providers that only expose raw pages cannot guarantee equivalent results without additional preparation. Continue supporting their existing access paths.

Keep the bounded interval composer. Its optimization remains useful for a fixed frame. Replace pixel-based membership decisions in the continuous prototype as prepared disclosure becomes available. No change to dataset scoring, source schemas or existing public methods is required by this record.

The [implementation specification](../specs/semantic-disclosure.md) separates required behavior from the candidate algorithm. Filter-dependent preparation remains open.
