# Memoria glossary

## Time and visibility

**Viewport** — The time range currently in focus. Its start is inclusive and its end is exclusive. A duration can intersect the viewport even when it starts before it.

**Source precision** — The finest unit the source supplies for a date or boundary. Knowing only the year of an event gives no evidence for a particular month or day.

**Axis resolution** — The unit used to label positions along the time axis. It describes the scale of the view, independently of the precision of any event.

**Uncertain occurrence** — One occurrence whose position is known only within bounds. A visit sometime between 1921 and 1925 is one example.

**Duration** — An event with a start and an end. A survey running from 1921 through 1925 is one example. Either boundary may itself be uncertain.

## Timeline items

**Timeline item** — An event, group or cluster represented in the viewport.

**Event** — One identifiable record in the chronological stream. It represents an occurrence or a duration.

**Group** — Two or more matching events sharing an exact starting instant. Their ends may differ. Sharing a calendar date alone does not establish simultaneity.

**Cluster** — A collection of events represented together because the viewport has limited space. Its interval describes their coverage in the view. It may include groups and can change when the reader zooms or resizes.

**Badge** — The visible count representing a group or cluster. It counts underlying events, including each member of a group.

## Presentation and interaction

**Caption** — Visible text identifying a timeline item and describing its time or count.

**Progressive disclosure** — Revealing more information as space permits or the reader asks for it.

**Disclosure level** — The amount of information shown for an item. Minimal, compact and expanded are persistent layout choices. Preview is temporary.

**Preview** — A temporary inspection of a group or cluster that leaves the viewport and event selection unchanged.

**Event selection** — The reader's choice of an individual event for full details.

**Cluster zoom** — Navigation into the interval represented by a cluster.

## Continuous navigation

**Camera** — A temporal anchor, its position in the viewport and the scale used to project nearby instants.

**Brush** — A selection of temporal boundaries that sets the camera to reveal the interval. The reader can scroll beyond either boundary.

**Layout region** — The part of the stream with prepared geometry, including content outside the viewport.

**Data region** — The part of the stream available for preparing the layout region and its neighbors.

**Interval composer** — The bounded layout strategy that maximizes visible compact cards in a fixed frame and expands them when space permits.
