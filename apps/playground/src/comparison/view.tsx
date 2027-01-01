import { useState, useMemo, useRef, useLayoutEffect, useEffect, type CSSProperties } from "react";
import {
  formatEventTime,
  defaultPriorityGap,
  type DisclosureItem,
  type DisclosurePage,
  type PreparedDisclosure,
  type TimelineEvent,
} from "@memoria/core";
import {
  scenarios as distributions,
  type Scenario as Distribution,
} from "../../../verification/src/disclosure-fixtures";
import {
  date,
  descriptions,
  fit,
  instantAt,
  layout,
  lowerBound,
  positionAt,
  prepareDataset,
  stepThreshold,
  type RowData,
  type Settings,
} from "./model";
import { strategies } from "./strategies";
import "./style.css";

const height = 360;
type Camera = { threshold: number; focus: bigint };
type Inspection = { stream: PreparedDisclosure; threshold: number; item: DisclosureItem };
function Inspector({
  stream,
  threshold,
  item,
  close,
  streams,
}: Inspection & { close: () => void; streams: RowData["streams"] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cursor, move] = useState<string>();
  const [page, show] = useState<DisclosurePage<TimelineEvent>>();
  useLayoutEffect(() => dialog.current!.showModal(), []);
  useEffect(() => {
    const controller = new AbortController();
    stream
      .getMembers({ threshold, key: item.key, limit: 6, cursor }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted && result.ok) show(result.value);
      });
    return () => controller.abort();
  }, [cursor, stream, threshold, item]);
  return (
    <dialog ref={dialog} onClose={close} aria-label="Inspect entries">
      <button className="exit" onClick={() => dialog.current!.close()}>
        Close
      </button>
      <h3>
        {item.kind === "event"
          ? item.event.title
          : item.count === 1
            ? "1 hidden event"
            : item.count + " " + (item.kind === "group" ? "simultaneous" : "clustered") + " events"}
      </h3>
      <p>Disclosure rank in each timeline</p>
      {page?.items.map((e) => (
        <section key={e.id}>
          <strong>
            {e.title} · {e.categories?.[0]} ·{" "}
            {e.scores
              ? "Importance " +
                e.scores.importance +
                " / 5" +
                (e.scores.relevance ? " · Relevance " + e.scores.relevance.toFixed(3) : "")
              : "Unscored"}
          </strong>
          <time>{formatEventTime(e.time, "expanded")}</time>
          <div className="first-levels">
            {streams.map((s, i) => (
              <span key={i} style={{ color: strategies[i]!.color }}>
                {strategies[i]!.name}{" "}
                <b>
                  {s.disclosureRank(e.id)}/{s.candidateCount}
                </b>
              </span>
            ))}
          </div>
        </section>
      ))}
      {(page?.previousCursor || page?.nextCursor) && (
        <footer>
          <button disabled={!page.previousCursor} onClick={() => move(page.previousCursor)}>
            Previous
          </button>
          <button disabled={!page.nextCursor} onClick={() => move(page.nextCursor)}>
            Next
          </button>
        </footer>
      )}
    </dialog>
  );
}

function Timeline({
  index,
  stream,
  bounds,
  camera,
  scroll,
  step,
  inspect,
}: {
  index: number;
  stream: PreparedDisclosure;
  bounds: RowData["bounds"];
  camera: Camera;
  scroll: (t: bigint) => void;
  step: (delta: number) => void;
  inspect: (s: Inspection) => void;
}) {
  const { name, color } = strategies[index]!;
  const { threshold, focus } = camera;
  const view = useMemo(() => layout(stream, threshold, bounds), [stream, threshold, bounds]);
  const frame = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const expected = useRef(-1);
  const lastView = useRef(view);
  const own = useRef<bigint | undefined>(undefined);
  useLayoutEffect(() => {
    const node = frame.current!;
    if (own.current !== focus || lastView.current !== view) {
      lastView.current = view;
      node.scrollTop = positionAt(view, focus);
      expected.current = node.scrollTop;
      setOffset(node.scrollTop);
    }
    own.current = undefined;
  }, [view, focus]);
  const first = lowerBound(view.cards, (c) => c.position >= offset - height);
  const last = lowerBound(view.cards, (c) => c.position > offset + height);
  return (
    <article style={{ "--accent": color } as CSSProperties} aria-label={name}>
      <div className="method">
        <h4>{name}</h4>
        <button disabled={threshold === 0} aria-label={"Zoom out " + name} onClick={() => step(-1)}>
          −
        </button>
        <button
          disabled={threshold === stream.candidateCount}
          aria-label={"Zoom in " + name}
          onClick={() => step(1)}
        >
          +
        </button>
      </div>
      <div className="metrics">
        <strong>
          Rank ≤ {threshold} / {stream.candidateCount}
        </strong>
        <span>
          {view.shown} shown · {view.clusters} clusters
        </span>
      </div>
      <div className="track">
        {stream.thresholds.map((t, i) => (
          <i key={i} className={t <= threshold ? "filled" : ""} />
        ))}
      </div>
      <div className="window" style={{ height }}>
        <div
          ref={frame}
          className="flow"
          tabIndex={0}
          role="region"
          aria-label={name + " timeline"}
          onKeyDown={(e) => {
            if (!e.metaKey && !e.ctrlKey && ["-", "=", "+"].includes(e.key)) {
              e.preventDefault();
              step(e.key === "-" ? -1 : 1);
            }
          }}
          onScroll={(e) => {
            const y = e.currentTarget.scrollTop;
            setOffset(y);
            if (y === expected.current) return;
            expected.current = -1;
            const t = instantAt(view, y);
            own.current = t;
            scroll(t);
          }}
        >
          <div className="rail" style={{ height: view.length + height }}>
            {view.cards.slice(first, last).map(({ item, start, end, position }) => {
              const event = item.kind === "event" ? item.event : undefined;
              const when = date(start),
                until = date(end - 1n);
              const label =
                item.kind === "cluster"
                  ? item.count === 1
                    ? "1 hidden event"
                    : item.count + " hidden events"
                  : item.kind === "group"
                    ? item.count + " simultaneous"
                    : item.event.title;
              return (
                <button
                  key={item.key}
                  className={"entry " + item.kind}
                  style={{ top: position + height / 2 - 32 }}
                  onClick={() => inspect({ stream, threshold, item })}
                >
                  <time>
                    {when}
                    {until !== when ? " – " + until : ""}
                  </time>
                  <span>
                    <b>{label}</b>
                    {event ? (
                      <small>{event.scores ? "★ " + event.scores.importance : "Unscored"}</small>
                    ) : (
                      <small aria-hidden="true">›</small>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="focus">
        Focus <b>{date(focus)}</b>
      </div>
    </article>
  );
}

function Overview({
  data,
  cameras,
  seek,
}: {
  data: RowData;
  cameras: Camera[];
  seek: (a: bigint, b: bigint) => void;
}) {
  const { bounds, histogram } = data;
  const width = Number(bounds.end - bounds.start);
  const max = Math.max(...histogram);
  const [drag, setDrag] = useState<[number, number]>();
  function position(e: React.PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  }
  const time = (x: number) => bounds.start + BigInt(Math.round(width * x));
  return (
    <div className="overview">
      <div
        className="bars"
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
          const x = position(e),
            a = drag[0];
          if (Math.abs(x - a) < 0.005) seek(time(x), time(x));
          else seek(time(Math.min(x, a)), time(Math.max(x, a)));
          setDrag(undefined);
        }}
      >
        {histogram.map((n, i) => (
          <i key={i} style={{ height: Math.sqrt(n / max) * 100 + "%" }} />
        ))}
        {cameras.map(({ focus }, i) => (
          <b
            key={i}
            style={{
              left: (100 * Number(focus - bounds.start)) / width + "%",
              background: strategies[i]!.color,
            }}
          />
        ))}
        {drag && (
          <span
            style={{
              left: 100 * Math.min(...drag) + "%",
              width: 100 * Math.abs(drag[1] - drag[0]) + "%",
            }}
          />
        )}
      </div>
      <div className="ends">
        <span>{date(bounds.start)}</span>
        <span>
          {drag
            ? date(time(Math.min(...drag))) + " – " + date(time(Math.max(...drag)))
            : "Click to jump · Drag to zoom"}
        </span>
        <span>{date(bounds.end - 1n)}</span>
      </div>
    </div>
  );
}

interface RowProps {
  distribution: Distribution;
  settings: Settings;
  linked: boolean;
  gap: number;
}
function Dataset(props: RowProps) {
  const node = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(props.settings.events <= 100);
  useEffect(() => {
    if (ready) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setReady(true);
      },
      { rootMargin: "400px" },
    );
    observer.observe(node.current!);
    return () => observer.disconnect();
  }, [ready]);
  if (ready) return <Row {...props} />;
  return (
    <div className="pending" ref={node}>
      <h3>{props.distribution}</h3>
    </div>
  );
}
function Row({ distribution, settings, linked, gap }: RowProps) {
  const prepare = useMemo(() => prepareDataset(distribution, settings), [distribution, settings]);
  const data = useMemo(() => prepare(gap), [prepare, gap]);
  const { bounds, streams } = data;
  const initial = () =>
    streams.map((stream) => ({
      threshold: stream.thresholds[0]!,
      focus: (bounds.start + bounds.end) / 2n,
    }));
  const [cameras, set] = useState(initial);
  const [inspection, inspect] = useState<Inspection>();
  function update(index: number, change: (cam: Camera, i: number) => Camera) {
    set((current) => current.map((cam, i) => (linked || i === index ? change(cam, i) : cam)));
  }
  return (
    <section aria-label={distribution} className="dataset">
      <div className="row-title">
        <h3>{distribution}</h3>
        <span>{descriptions[distribution]}</span>
        <strong>
          {data.count} events
          {data.count !== settings.events
            ? " · " + (settings.events - data.count) + " excluded"
            : ""}
        </strong>
        <button onClick={() => set(initial())}>Reset row</button>
      </div>
      <Overview
        data={data}
        cameras={cameras}
        seek={(a, b) =>
          set(
            cameras.map((cam, i) =>
              a === b ? { ...cam, focus: a } : fit(streams[i]!, bounds, a, b, height),
            ),
          )
        }
      />
      <div className="matrix">
        {streams.map((stream, index) => (
          <Timeline
            key={index}
            index={index}
            stream={stream}
            bounds={bounds}
            camera={cameras[index]!}
            inspect={inspect}
            scroll={(focus) => update(index, (cam) => ({ ...cam, focus }))}
            step={(delta) =>
              update(index, (cam, i) => ({
                focus: cameras[index]!.focus,
                threshold: stepThreshold(streams[i]!.thresholds, cam.threshold, delta),
              }))
            }
          />
        ))}
      </div>
      {inspection && (
        <Inspector {...inspection} streams={streams} close={() => inspect(undefined)} />
      )}
    </section>
  );
}

export function Comparison() {
  const [settings, configure] = useState<Settings>({ seed: 42, events: 100, years: 1000 });
  const [filter, filterBy] = useState("all");
  const [linked, link] = useState(true);
  const [gap, setGap] = useState(defaultPriorityGap);
  return (
    <main className="compare">
      <nav>
        <h1>Memoria / Playground</h1>
        <a href="?continuous">Continuous timeline</a>
        <a href="?">Home</a>
      </nav>
      <header>
        <h2>Disclosure comparison</h2>
        <details>
          <summary>How the algorithms work</summary>
          <p>
            Each row uses identical dates, scores and groups. Zoom steps start at ten candidates and
            double. Brushing can stop at any rank, including below ten. Each exact-start group
            counts as one candidate. Shown counts include every member.
          </p>
          {strategies.map((s) => (
            <p key={s.name}>
              <b>{s.name}</b> · {s.description}
            </p>
          ))}
          <p>
            Spacing is compressed for reading. The overview shows start dates proportionally, with
            square-root bar heights. Click a card for source dates, importance and the rank at which
            each method reveals the event. Stars show just the importance signal. The gap applies to
            weighted priority, which also uses relevance, influence and statistical scores. Ranks
            start at one.
          </p>
        </details>
      </header>
      <div className="controls">
        <label>
          Distribution
          <select value={filter} onChange={(e) => filterBy(e.target.value)}>
            <option value="all">All distributions</option>
            {distributions.map((d) => (
              <option key={d} value={d}>
                {d[0]!.toUpperCase() + d.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Events
          <select
            value={settings.events}
            onChange={(e) => configure({ ...settings, events: +e.target.value })}
          >
            {[50, 100, 500, 1000, 2500].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Period
          <select
            value={settings.years}
            onChange={(e) => configure({ ...settings, years: +e.target.value })}
          >
            {[40, 200, 1000].map((n) => (
              <option key={n} value={n}>
                {n} years
              </option>
            ))}
          </select>
        </label>
        <label>
          Seed
          <input
            type="number"
            min={0}
            max={2147483647}
            value={settings.seed}
            onChange={(e) => {
              if (e.target.validity.valid) configure({ ...settings, seed: Number(e.target.value) });
            }}
          />
        </label>
        <label>
          Priority gap
          <select value={gap} onChange={(e) => setGap(Number(e.target.value))}>
            {[0, 0.01, 0.025, defaultPriorityGap, 0.1, 0.2, 0.5].map((value) => (
              <option key={value} value={value}>
                {value === 0 ? "0 (off)" : value}
              </option>
            ))}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={linked} onChange={(e) => link(e.target.checked)} />
          Link scroll & zoom
        </label>
      </div>
      <p className="help">
        Scroll a timeline or use + and − to step between rank presets. Linked timelines follow the
        same date and step together within each row.
      </p>
      {distributions
        .filter((d) => filter === "all" || d === filter)
        .map((d) => (
          <Dataset
            key={d + JSON.stringify(settings)}
            distribution={d}
            settings={settings}
            linked={linked}
            gap={gap}
          />
        ))}
    </main>
  );
}
