import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatInstant, type EventSummary, type TimelineEvent } from "@memoria/core";
import {
  bounds,
  disclosure,
  lastThreshold,
  restore,
  fit,
  zoom,
  gapHeight,
  initial,
  overview,
  prepare,
  requestMembers,
  ticks,
} from "./model";

import "./view.css";

const year = (instant: bigint) => formatInstant(instant).slice(0, 4);
type Card = ReturnType<typeof prepare>["cards"][number];

function Inspector({ card, close }: { card: Card; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { item, threshold } = card;
  const [selected, select] = useState<EventSummary | undefined>(
    item.kind === "event" ? item.event : undefined,
  );
  const [members, setMembers] = useState<readonly TimelineEvent[]>([]);
  const [cursor, page] = useState<string>();
  const [next, setNext] = useState<string>();
  useEffect(() => {
    if (item.kind === "event") return;
    return requestMembers(disclosure, { threshold, key: item.key, limit: 6, cursor }, (result) => {
      setMembers((current) => (cursor ? [...current, ...result.items] : result.items));
      setNext(result.nextCursor);
    });
  }, [item, threshold, cursor]);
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
          (item.kind === "group" ? "Simultaneous events" : "Events in this interval")}
      </h2>
      {selected ? (
        <>
          <time>{String(selected.time.start)}</time>
          <p>{selected.summary}</p>
          {item.kind !== "event" && (
            <button onClick={() => select(undefined)}>All {item.count} entries</button>
          )}
        </>
      ) : (
        members.map((event) => (
          <button className="member" key={event.id} onClick={() => select(event)}>
            {String(event.time.start).slice(0, 4)} · {event.title}
          </button>
        ))
      )}
      {!selected && next && (
        <button className="member" onClick={() => page(next)}>
          Show more
        </button>
      )}
    </dialog>
  );
}

function brushRange(a: number, b: number) {
  return {
    start: year(overview.invert(Math.min(a, b))),
    end: String(Math.min(+bounds.end, +year(overview.invert(Math.max(a, b))) + 1)),
  };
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
  const [drag, setDrag] = useState<{ anchor: number; current: number; width: number }>();
  const [start, end] = drag
    ? [Math.min(drag.anchor, drag.current), Math.max(drag.anchor, drag.current)]
    : [from, to];
  const preview = drag && brushRange(start, end);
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
          setDrag({ anchor: x, current: x, width: e.currentTarget.clientWidth });
        }}
        onPointerMove={(e) => {
          if (drag && e.isPrimary) setDrag({ ...drag, current: position(e) });
        }}
        onPointerCancel={() => setDrag(undefined)}
        onPointerUp={(e) => {
          if (!drag || !e.isPrimary) return;
          const x = position(e);
          setDrag(undefined);
          if (Math.abs(drag.anchor - x) < 0.005) return;
          const range = brushRange(drag.anchor, x);
          setDraft(range);
          fit(range);
        }}
      >
        {ticks.map((position) => (
          <i key={position} style={{ left: position * 100 + "%" }} />
        ))}
        <div style={{ left: start * 100 + "%", width: (end - start) * 100 + "%" }} />
        {preview &&
          drag &&
          ((end - start) * drag.width < 72 ? (
            <span
              className="paired"
              style={{ left: "clamp(44px," + (start + end) * 50 + "%, 100% - 44px)" }}
            >
              {preview.start}–{preview.end}
            </span>
          ) : (
            <>
              <span style={{ left: "clamp(22px," + start * 100 + "%, 100% - 22px)" }}>
                {preview.start}
              </span>
              <span style={{ left: "clamp(22px," + end * 100 + "%, 100% - 22px)" }}>
                {preview.end}
              </span>
            </>
          ))}
      </div>
      <div className="ends">
        <span>{bounds.start}</span>
        {preview ? (
          <strong role="status" className="brush-years">
            From {preview.start} to {preview.end}
          </strong>
        ) : (
          <span>Drag to fit an interval</span>
        )}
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
              value={(preview ?? draft)[side]}
              min={side === "start" ? +bounds.start : +(preview ?? draft).start + 1}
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

function openCamera(height: number) {
  return restore(location.hash.slice(1), height);
}

export function Continuous() {
  const viewport = useRef<HTMLDivElement>(null);
  const [{ camera, threshold }, move] = useState(() => openCamera(640));
  const { size: height, offset, scale } = camera;
  const [detail, inspect] = useState<Card>();
  const zoomTarget = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (zoomTarget.current && !zoomTarget.current.isConnected)
      viewport.current?.focus({ preventScroll: true });
    zoomTarget.current = null;
  }, [threshold]);
  const layout = useMemo(() => prepare(threshold, scale), [threshold, scale]);
  useLayoutEffect(() => {
    performance.clearMarks("memoria.prepare");
    performance.mark("memoria.prepare");
  }, [layout]);
  useLayoutEffect(() => {
    const node = viewport.current!;
    const restore = () => move(openCamera(node.clientHeight));
    restore();
    window.addEventListener("hashchange", restore);
    const observer = new ResizeObserver(() =>
      move((current) =>
        node.clientHeight === current.camera.size
          ? current
          : { ...current, camera: current.camera.resize(node.clientHeight) },
      ),
    );
    observer.observe(node);
    return () => {
      window.removeEventListener("hashchange", restore);
      observer.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    const node = viewport.current!;
    if (Math.abs(node.scrollTop - offset) > 0.5) node.scrollTop = offset;
  }, [offset, scale]);
  useEffect(() => {
    const timer = window.setTimeout(
      () => history.replaceState(history.state, "", "#v3-" + threshold + "-" + camera.snapshot()),
      150,
    );
    return () => clearTimeout(timer);
  }, [camera, threshold]);
  function step(delta: number, x = height / 2) {
    move(zoom(threshold, camera, delta, x));
  }
  const start = camera.invert(0);
  const end = camera.invert(height);
  const nearby = (at: number) => at >= offset - height && at <= offset + 2 * height;

  return (
    <main className="continuous">
      <header>
        <h1>Memoria / Continuous timeline</h1>
        <a href="?">Playground</a>
      </header>
      <h2>Coastal field notes</h2>
      <Overview
        from={overview.project(start)}
        to={overview.project(end)}
        fit={(range) => move(fit(range, height))}
      />
      <div className="status">
        <div className="zoom">
          <button aria-label="Zoom out" disabled={threshold === 2} onClick={() => step(-1)}>
            −
          </button>
          <button
            aria-label="Zoom in"
            disabled={threshold === lastThreshold}
            onClick={() => step(1)}
          >
            +
          </button>
          <button onClick={() => move(fit(bounds, height))}>Full history</button>
        </div>
        <small>
          Rank ≤ {threshold}/{lastThreshold}
        </small>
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
          move((current) => ({
            ...current,
            camera: current.camera.scrollBy(y - current.camera.offset),
          }));
        }}
        onKeyDown={(e) => {
          if (e.key === "+" || e.key === "=" || e.key === "-") {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            e.preventDefault();
            zoomTarget.current = document.activeElement;
            step(e.key === "-" ? -1 : 1);
          }
        }}
        onDoubleClick={(e) => {
          if (!(e.target as Element).closest("button"))
            step(1, e.clientY - e.currentTarget.getBoundingClientRect().top);
        }}
      >
        <div className="surface" data-threshold={threshold} style={{ height: layout.length }}>
          {layout.gaps
            .filter((g) => nearby(g.center))
            .map((gap) => {
              const first = year(gap.start);
              const last = year(gap.end);
              return (
                <div
                  key={first}
                  className="hiatus"
                  style={{ top: gap.center - gapHeight / 2, height: gapHeight }}
                >
                  <b aria-hidden="true">//</b>
                  <div>
                    {first}–{last} · {+last - +first} years compressed
                  </div>
                </div>
              );
            })}
          {layout.cards.map((card) => {
            if (!nearby(card.at) && detail !== card) return null;
            const { item } = card;
            const title =
              item.kind === "event"
                ? item.event.title
                : item.kind === "group"
                  ? "Simultaneous events"
                  : item.count === 1
                    ? "View one entry"
                    : "Events through " + year(card.end);
            return (
              <button
                className="entry"
                key={
                  item.kind === "event"
                    ? "event:" + item.event.id
                    : item.kind === "group"
                      ? "group:" + item.start
                      : item.key
                }
                data-kind={item.kind}
                data-detail={card.expanded ? "expanded" : "compact"}
                style={{ top: card.top, height: card.size }}
                onClick={() => inspect(card)}
              >
                <time>{year(card.start)}</time>
                <b className={item.kind !== "event" ? "count" : "dot"}>
                  {item.kind !== "event" ? item.count : null}
                </b>
                <span>
                  <strong>{title}</strong>
                  {card.expanded && item.kind === "event" && <span>{item.event.summary}</span>}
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
