# Progressive disclosure and exploration of timeline items

**Status** Proposed behavior. The [contract guide](../contracts.md) describes the shipped API. See [ADR 0001](../adr/0001-timeline-disclosure.md) and the [glossary](../../GLOSSARY.md).

## Reader goal

A reader scanning a century of events should be able to tell whether “5” means five events at one instant or five events spread over an interval. They should be able to inspect either badge without losing their place, zoom into a crowded interval, then choose an individual event.

## Starting point

[PR #31](https://github.com/GenaroVS/Memoria/pull/31) added adaptive UTC tick labels. [PR #32](https://github.com/GenaroVS/Memoria/pull/32) distinguished uncertain occurrences from durations. Both are on main. The viewer already measures compact and expanded cards and supports paged group previews. Cluster badges currently show a count with a generic tooltip. Member lists currently show titles alone.

The requirements below extend that behavior. Examples illustrate English copy. The underlying meaning and interactions are required.

## 1. Scan the timeline

| Item | Minimal | Compact | Expanded | Activate |
| --- | --- | --- | --- | --- |
| Event | Marker | Title and time | Title, time, available summary and categories | Open event details |
| Group | Count with stacked marker | 5 simultaneous events | 5 simultaneous events · 14:30 UTC | Open or retain the member list |
| Cluster | Count with interval bracket | 47 events in range | 47 events · 1920–1929 | Zoom into the interval |

- Distinguish the badges by shape or visible text even in monochrome. Give each control an accessible name identifying its kind, count, time context and action. Give event controls a title and meaningful time description. Readers must be able to select an event even when only its marker is visible. Avoid duplicate focus stops for one event.
- Measure the actual text in the current orientation. Keep counts intact. If even minimal badges collide, request a smaller item budget using the existing retry mechanism.
- Maximize the number of visible compact event captions first. Break ties by aggregate rank, prior visibility and stable order. Expand in rank order only when the chosen captions still fit. Skip expansions that add no information. Keep chronological order when scores are absent.
- Reevaluate on viewport, filter, container or content changes. A sparse century may fit expanded cards while a crowded day may fit only markers. No fixed zoom threshold forces expansion.
- A group shares an exact start instant, even across equivalent UTC offsets. Its occupied range may include differing end times. Use the shared start for its caption. A cluster uses its represented interval and filtered event count. Never infer simultaneity from rounded captions.

## 2. Describe time consistently

Use the axis resolution chosen for the viewport before collision filtering. Preserve the existing tick sampling, UTC context across midnight and distinct-label rules. The following table specifies preferred event and group captions for an exact instant on 20 July 1969 at 20:17:40 UTC.

| Axis resolution | Compact | Expanded |
| --- | --- | --- |
| Year | 1969 | 20 Jul 1969 |
| Month | Jul 1969 | 20 Jul 1969 |
| Day | 20 Jul 1969 | 20 Jul 1969 · 20:17 |
| Minute | 20:17 | 20 Jul 1969 · 20:17:40 |
| Second | 20:17:40 | 20 Jul 1969 · 20:17:40 |
| Millisecond | Include supplied fractional seconds | Full date and supplied clock precision |

1. Cap detail at source precision. Keep calendar dates in their written calendar unit. Display clock times in UTC with an explicit or shared UTC label. Include the date whenever a clock alone could refer to multiple days. Event details expose full supplied precision and preserve offset information.
2. Preserve approximation, explicit precision and uncertain boundaries at every textual level. A year-only event stays “1969” even on a minute axis. Never turn an approximate year into a bounded interval.
3. Use “Between 1921 and 1925” for one uncertain occurrence and “1921 – 1925” for a duration. Expand these to “Occurred sometime between 1921 and 1925” and “From 1921 through 1925”. Describe uncertain starts and ends separately. Use “until” for an exclusive timestamp end.
4. If shortening would collapse distinct boundaries, restore enough precision to distinguish them. Fall back to the original temporal wording when necessary. A card describes the full event even if the viewport clips its duration.
5. Cluster bounds follow half-open query semantics. A range from 1920-01-01 up to but excluding 1930-01-01 can read “1920–1929”. For partial units, use precise boundaries and make the exclusive end clear in preview. Identify uncertain coverage. Never describe a cluster as one continuous event or derive navigation bounds from its text.
6. Add secondary time descriptions to chronological and group member lists. If equal titles and shortened dates hide a meaningful difference, use fuller wording, including distinct ends. Keep individual records separately selectable even if all displayed fields match.

## 3. Select events and inspect badges

Activating an event opens its details directly. Fetch full event details only on selection. Hovering or focusing an event leaves the selection unchanged.

### Group and cluster previews

Hovering over a badge or focusing it with the keyboard opens its preview. Keep it available while the pointer or focus is in the trigger or preview. Escape dismisses it and restores focus to the trigger without immediately reopening it. Leaving both or tapping outside dismisses it. Opening a preview must never change the selected event or range.

| Preview | Required content | Action |
| --- | --- | --- |
| Group | Count, full shared instant, paged member titles and times | Choose a member or load more |
| Cluster | Count, represented bounds, elapsed span and any coverage uncertainty | Zoom into interval |

Enter, Space and click activate the focused control. A group opens on focus, so activation keeps the list available. On touch, provide an explicit preview affordance alongside direct activation so inspection never requires hover. Keep preview controls keyboard reachable. Preserve group pagination, retry and focus on newly loaded members.

Only groups use exact-start paging. A cluster preview requires no member query. Omit unavailable optional content. Ignore stale responses after navigation or filter changes.

## 4. Explore a cluster

1. Resolve the selected cluster against the current snapshot, filters and viewport. Intersect its normalized half-open range with the current viewport and dataset bounds. Ignore stale targets.
2. Allow zoom only for a nonempty strict subrange. For unchanged or invalid ranges, explain that further zoom is unavailable and offer the chronological list. Do not add a history entry. Overlapping durations can cause this case.
3. Save the previous range for each successful zoom. Navigate through the controller's brush behavior, preserving filters, orientation and the dataset. Clear prior event selection as a brush does. Never assign a cluster an event ID.
4. Synchronize the overview, range controls and restorable navigation state. Dismiss the preview, move focus to a stable timeline control and announce the new range. Requery the bounded viewport. Its results may include individual events, groups or smaller clusters.
5. Provide a keyboard-accessible return action that restores the previous range one step at a time. Keep current filters. Clear this history on dataset replacement or reset. Returning restores the range only.

Zoom shows all matching events intersecting the new range. The result count can differ from the badge count because the provider may have displayed other events separately in the same interval.

## 5. Integration boundaries

Keep existing two-argument custom event renderers working. Offer resolved temporal text and accessibility context through an additive argument. Measurement and final rendering must use the same content. Keep the existing compact and expanded callback levels. The host owns markers, badges, badge previews and navigation.

Static and remote providers must support the same behavior with existing bounded viewport, page and detail queries. Do not fetch full history, recompute dataset scores or invoke Jev during exploration. New scoring rules, provider-generated prose, cluster membership APIs and automatic summaries of dominant categories are outside scope.

## Acceptance checks

Verify observable behavior through core contracts and the rendered viewer. Use deterministic fixtures and repeat navigation checks with in-memory and delayed remote providers.

| Scenario | Expected result |
| --- | --- |
| A five-day range, then a five-minute range crossing midnight | Daily ticks remain distinct. Clock labels retain date context across midnight. |
| A year-only event and a precise instant at several resolutions | Only the precise instant gains clock detail. Event details retain the original precision. |
| Two “Harbor survey” events, one uncertain and one lasting 1921–1925 | Cards, lists, accessible names and details distinguish their meaning. |
| Two offset-equivalent exact starts, different ends and a calendar-only start | Only the exact starts group. Member dates expose distinct ends. Zoom cannot separate equal instants. |
| Narrow and wide layouts in both orientations, with a custom renderer | Counts survive remeasurement, captions avoid collisions and expanded content never displaces a chosen compact caption. |
| Keyboard, pointer and touch activation of an event | Event details open directly, once per activation. |
| Hover, focus, Escape and touch on group and cluster badges | Inspection leaves navigation unchanged. Activation performs the corresponding action exactly once. |
| Zoom twice, return twice, then restore a saved range | Overview and controls agree with each range. Filters persist. No cluster becomes selected. |
| A cluster spanning the entire viewport or a stale preview | No navigation loop, extra history entry or stale result. The reader can still reach the list. |
| Delayed member page, failed retry and subsequent filter change | Retry stays scoped to the group. Old responses never replace current content. Cluster preview issues no member request. |
