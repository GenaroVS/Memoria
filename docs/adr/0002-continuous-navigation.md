# 0002. Navigate one continuous timeline

**Status** Accepted for incremental implementation. See [ADR 0003](0003-event-disclosure.md) for event eligibility and the [migration plan](../specs/continuous-timeline.md).

## Context

The interval composer makes good use of a fixed frame. A small change to the range can change its winning card set, gap eligibility and scale. Repeating that optimization during scrolling can move an event underneath the reader. Switching layouts on the first scroll would also make the same interval look different depending on how the reader arrived.

## Decision

Brushing sets a scale and position that reveal the selected boundaries. It makes no promise about the maximum number of cards. Scrolling moves the camera at the established scale, including past either boundary. Zoom changes detail while keeping the instant under the focal point fixed where dataset bounds permit. The proportional overview reports the visible range and accepts new brushes.

At a fixed scale, preserve temporal anchors, membership and placement as the viewport and buffers move. Traverse neighboring items chronologically and reveal finer detail on zoom. Indexed queries or cursors can implement these operations without storing a tree of every possible interval. Reuse prepared scores. Keep groups at their exact shared start and preserve the identities, counts and actions defined by [ADR 0001](0001-timeline-disclosure.md). Its priority for maximizing visible captions continues to apply to bounded composition. Continuous layout gives priority to stable geometry.

Compress only verified empty spans with known boundaries. Consider duration coverage and uncertainty. A change of scale needs a visible break, boundaries and elapsed time with reserved space. Use proportional spacing when evidence or clearance is insufficient. Determine compression independently of card count and viewport edges. Keep ordinary scroll velocity under the reader's control.

Separate the visible viewport, layout buffer and data buffer. Replenish the latter two before reaching their edges. Preserve an on-screen anchor while extending or rebasing the surface. Keep projection, aggregation and layout independent of React. Providers own bounded data access. Renderers own measurement, interaction, virtualization and focus.

## Consequences

A view may show fewer cards. Dense neighborhoods need accessible disclosure and deterministic aggregation. Remote providers may need coverage metadata to enable compression. Preparing adjacent content trades memory for predictable scrolling. Very long histories require local coordinates and bounded caches.

Retain the interval composer behind the existing placement API. Keep its dynamic programming and frontier pruning private to composition. It can still feed interactive renderers. Defer a separate presentation mode and new public composition API until a consumer needs them.
