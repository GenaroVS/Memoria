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

**Cluster** — An aggregate of events that can include groups. The bounded viewer clusters by available capacity. In the continuous stream, each cluster summarizes a consecutive run of undisclosed events at a semantic level.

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

**Layout buffer** — Prepared geometry around the viewport, including offscreen items.

**Data buffer** — Retrieved items and coverage metadata available to extend the layout buffer.

**Page** — A bounded delivery of ordered results. Page boundaries have no bearing on semantic eligibility.

**Interval composer** — The bounded layout strategy that maximizes visible compact cards in a fixed frame and expands them when space permits.

## Prepared semantic disclosure

**Importance** — An event's significance under a dataset scoring context and rubric. Local competition leaves this score intact.

**Ranking context** — The snapshot, scoring context, rubric, ranking weights and disclosure policy version used to prepare eligibility.

**Local density** — The concentration of events around an event in chronological time. A dense neighborhood increases competition for early disclosure.

**Disclosure rank** — A candidate's one-based position in the order of revelation. Exact-start group members share a rank.

**Disclosure threshold** — The number of candidates admitted from that order across a snapshot. A threshold of zero summarizes the whole history in one cluster when the stream is nonempty.

**Semantic level** — A preset disclosure threshold. Level zero is the first preset. Brushing can choose a threshold between presets or below the first one. Finer levels reveal additional events while keeping previous ones eligible. The existing disclosure level describes how much information a card or badge displays.

**Minimum semantic level** — The first level at which an event qualifies for individual representation or representation in its exact-start group under a ranking context.

**Prepared disclosure** — The mapping from event IDs to disclosure ranks within one ranking context. Minimum levels are derived from the chosen presets.
