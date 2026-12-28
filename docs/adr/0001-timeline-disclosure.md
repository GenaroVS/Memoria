# 0001. Share timeline disclosure rules across renderers

**Status** Accepted for design. Implementation is pending.

## Context

Axis labels already adapt to the visible range. Event wording distinguishes a possible occurrence from a duration. A group and a cluster can both appear as “5”, yet only the group has a shared instant and an exact-start member query. A count or a pair of dates cannot determine the correct wording or action.

## Decision

Keep a pure presentation policy in core. Given a typed timeline item, axis resolution and disclosure level, it supplies caption content, temporal wording, an accessible description and the appropriate action. Use the same temporal rules for lists and previews. Keep source times intact.

- The provider determines item identity, membership, count and coverage.
- The policy supplies alternative presentations without fetching data or measuring the screen.
- Layout chooses among measured alternatives. It retains the existing priorities for visible captions and collision avoidance.
- The renderer measures and displays the chosen content, manages focus and previews, and delegates navigation to the controller. Custom event renderers can consume the same resolved information.
- The controller owns viewport changes and event selection. A cluster zoom uses the existing range navigation semantics. Only an event has a selectable event ID.

## Alternatives and consequences

Formatting independently in each component would be quicker initially. It would duplicate uncertainty and endpoint rules across cards, lists, accessible names and custom renderers. Asking the provider for final strings would couple remote queries to display size and make resizing dependent on data access.

Sharing the policy adds a contract for consumers and requires measuring the actual formatted alternatives. In return, headless and visual consumers can agree on meaning while choosing their own typography. Changes to wording can affect layout, so verification must cover both the pure policy and the rendered viewer.

See the [glossary](../../GLOSSARY.md) and [behavior specification](../specs/timeline-disclosure.md).
