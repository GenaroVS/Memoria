# 0004. Separate disclosure order from zoom steps

**Status** Accepted for the continuous prototypes. Refines [ADR 0003](0003-event-disclosure.md).

## Context

Temporal separation produced uneven jumps in dense periods. A brush may fit more candidates than one zoom preset and fewer than the next. Reranking a brush locally would make scrolling out of the brush ambiguous.

## Decision

Prepare one deterministic global order per authorized ranking context. Every candidate receives a distinct one-based rank. Members of an exact-start group share it. Reveal the prefix ending at the selected threshold and present it chronologically. Presets and brushing select thresholds independently. Keep the threshold fixed while scrolling, including across page boundaries. Changing presets leaves the ranking intact.

Use local prominence as the fast prototype default and progressive selection as the quality reference. Retire fixed and content-driven separation from the comparison. Keep the earlier fixed schedule only for compatibility, including recovery of focal dates from existing links.

## Consequences

The provider can serve arbitrary cutoffs using the same membership and paging rules. The number of candidates is predictable, though the number of records and clusters varies. The comparison measures the two orders against the same inputs. Neither is approved as a production default. In particular, suppression by an undisclosed neighbor can leave substantial periods without a revealed event. See the [evaluation](../disclosure-benchmark.md).
