import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatInstant, type TimelineEvent } from "@memoria/core";
import { bounds, gapHeight, hiatus, initial, overview, prepare, ticks } from "./model";

import "./view.css";

const year = (instant: bigint) => formatInstant(instant).slice(0, 4);
type Card = ReturnType<typeof prepare>["cards"][number];

function Inspector({ card, close }: { card: Card; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<TimelineEvent | undefined>(
    card.members.length === 1 ? card.members[0] : undefined,
  );
  useLayoutEffect(() => {
    dialog.current!.showModal();
  }, []);
  return (
    <dialog ref={dialog} onClose={close} aria-labelledby="detail-title">
      <button className="close" onClick={() => dialog.current!.close()}>
        Close
      </button>
      <small>Station log</small>
      <h2 id="detail-title">
        {selected?.title ??
          (card.start === card.end ? "Simultaneous events" : "Events in this interval")}
      </h2>
      {selected ? (
        <>
          <time>{String(selected.time.start)}</time>
          <p>{selected.summary}</p>
          {card.members.length > 1 && (
            <button onClick={() => select(undefined)}>All {card.members.length} entries</button>
          )}
        </>
      ) : (
        card.members.map((event) => (
          <button className="member" key={event.id} onClick={() => select(event)}>
            {String(event.time.start).slice(0, 4)} · {event.title}
          </button>
        ))
      )}
    </dialog>
  );
}

function Overview({
  from,
  to,
  fit,
}: {
  from: number;
  to: number;
  fit: (range: typeof bounds) => void;
}) {
  const [drag, setDrag] = useState<[number, number]>();
  const [start, end] = drag ? [Math.min(...drag), Math.max(...drag)] : [from, to];
  const [draft, setDraft] = useState(initial);
  function position(event: React.PointerEvent) {
    const box = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
  }
  return (
    <section aria-label="Overview">
      <div
        className="brush"
        aria-hidden="true"
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const x = position(e);
          setDrag([x, x]);
        }}
        onPointerMove={(e) => {
          if (drag && e.isPrimary) setDrag([drag[0], position(e)]);
        }}
        onPointerCancel={() => setDrag(undefined)}
        onPointerUp={(e) => {
          if (!drag || !e.isPrimary) return;
          const x = position(e);
          setDrag(undefined);
          if (Math.abs(drag[0] - x) < 0.005) return;
          const range = {
            start: year(overview.invert(Math.min(drag[0], x))),
            end: String(Math.min(+bounds.end, +year(overview.invert(Math.max(drag[0], x))) + 1)),
          };
          setDraft(range);
          fit(range);
        }}
      >
        {ticks.map((position) => (
          <i key={position} style={{ left: position * 100 + "%" }} />
        ))}
        <div style={{ left: start * 100 + "%", width: (end - start) * 100 + "%" }} />
      </div>
      <div className="ends">
        <span>{bounds.start}</span>
        <span>Drag to fit an interval</span>
        <span>{bounds.end}</span>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          fit({ start: String(+draft.start), end: String(+draft.end) });
        }}
      >
        {(["start", "end"] as const).map((side) => (
          <label key={side}>
            {side === "start" ? "From" : "To"}{" "}
            <input
              type="number"
              required
              value={draft[side]}
              min={side === "start" ? +bounds.start : +draft.start + 1}
              max={side === "end" ? +bounds.end : +bounds.end - 1}
              onChange={(e) => setDraft({ ...draft, [side]: e.target.value })}
            />
          </label>
        ))}
        <button>Fit years</button>
      </form>
    </section>
  );
}

export function Continuous() {
  const viewport = useRef<HTMLDivElement>(null);
  const [height, resize] = useState(640);
  const [range, fit] = useState(initial);
  const [offset, scroll] = useState(0);
  const [detail, inspect] = useState<Card>();
  const layout = useMemo(() => {
    performance.clearMarks("memoria.prepare");
    performance.mark("memoria.prepare");
    return prepare(range, height);
  }, [range, height]);
  useLayoutEffect(() => {
    const node = viewport.current!;
    const observer = new ResizeObserver(() => resize(node.clientHeight));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const previous = useRef<{
    layout: typeof layout;
    range: typeof range;
    offset: number;
    height: number;
  }>(null);
  useLayoutEffect(() => {
    const node = viewport.current!;
    const old = previous.current;
    // Preserve the center date on resize. A new brush deliberately moves it.
    node.scrollTop =
      old && old.range === range
        ? layout.scale.project(old.layout.scale.invert(old.offset + old.height / 2)) - height / 2
        : layout.top;
    previous.current = { layout, range, height, offset: node.scrollTop };
    scroll(node.scrollTop);
  }, [layout, range, height]);
  const start = layout.scale.invert(offset);
  const end = layout.scale.invert(offset + height);
  const nearby = (at: number) => at >= offset - height && at <= offset + 2 * height;
  const gap = layout.gap;
  return (
    <main className="continuous">
      <header>
        <h1>Memoria / Continuous timeline</h1>
        <a href="?">Playground</a>
      </header>
      <h2>Coastal field notes</h2>
      <Overview from={overview.project(start)} to={overview.project(end)} fit={fit} />
      <div className="status">
        <span>Station log · Scroll to explore</span>
        <output>
          {year(start)} – {year(end)}
        </output>
      </div>
      <div
        ref={viewport}
        className="scroll"
        role="region"
        aria-label="Continuous timeline"
        tabIndex={0}
        onScroll={(e) => {
          const y = e.currentTarget.scrollTop;
          if (previous.current) previous.current.offset = y;
          scroll(y);
        }}
      >
        <div className="surface" style={{ height: layout.length }}>
          {!gap && start > hiatus.start && end < hiatus.end && (
            <p className="empty">
              No readings here. The station closed in {year(hiatus.start)} and reopened in{" "}
              {year(hiatus.end)}.
            </p>
          )}
          {gap && nearby(gap.center) && (
            <div className="hiatus" style={{ top: gap.center - gapHeight / 2, height: gapHeight }}>
              <b aria-hidden="true">//</b>
              <div>
                {year(gap.start)}–{year(gap.end)}
                <br />
                {+year(gap.end) - +year(gap.start)} years compressed
              </div>
            </div>
          )}
          {layout.cards.map((card) => {
            if (!nearby(card.at) && detail !== card) return null;
            const first = card.members[0]!;
            const many = card.members.length > 1;
            const simultaneous = card.start === card.end;
            return (
              <button
                className="entry"
                key={first.id}
                data-detail={card.expanded ? "expanded" : "compact"}
                style={{ top: card.top, height: card.size }}
                onClick={() => inspect(card)}
              >
                <time>{year(card.start)}</time>
                <b className={many ? "count" : "dot"}>{many ? card.members.length : null}</b>
                <span>
                  <strong>
                    {many
                      ? simultaneous
                        ? "Simultaneous events"
                        : "Events through " + year(card.end)
                      : first.title}
                  </strong>
                  {card.expanded && <span>{first.summary}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {detail && <Inspector card={detail} close={() => inspect(undefined)} />}
    </main>
  );
}
