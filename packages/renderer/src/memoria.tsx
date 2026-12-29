import {
  useState,
  useMemo,
  useLayoutEffect,
  useRef,
  useEffect,
  useSyncExternalStore,
  useImperativeHandle,
  type ReactNode,
  type CSSProperties,
} from "react";
import {
  type BadgeText,
  createTimelineController,
  createScale,
  normalizeRange,
  formatInstant,
  timelineCaptions,
  measure,
  place,
  formatEventTime,
  type EventSummary,
  type EventProvider,
  type Size,
  type ProviderResult,
  type ViewportItem,
} from "@memoria/core";
import type { MemoriaProps } from "./index.js";
import { Members } from "./members.js";
import { BadgeCount, Shared, SharedScope } from "./shared-popover.js";

function useRequest<T>(
  provider: EventProvider,
  key: string,
  load: (signal: AbortSignal) => ProviderResult<T>,
) {
  const cache = useMemo(() => new Map<string, T>(), [provider]);
  const [result, set] = useState<{
    provider: EventProvider;
    key: string;
    value?: T;
    error?: string;
  }>();
  useEffect(() => {
    if (!key || cache.has(key)) return;
    const a = new AbortController();
    load(a.signal).then(
      (r) => {
        if (a.signal.aborted) return;
        if (r.ok) {
          if (cache.size >= 4) cache.delete(cache.keys().next().value!);
          cache.set(key, r.value);
        }
        set({ provider, key, ...(r.ok ? { value: r.value } : { error: r.message }) });
      },
      () => {
        if (!a.signal.aborted) set({ provider, key, error: "Unavailable" });
      },
    );
    return () => a.abort();
  }, [provider, key]);
  if (cache.has(key)) return { value: cache.get(key), error: undefined };
  return result?.provider === provider && result.key === key ? result : undefined;
}
const empty: ViewportItem[] = [];
export function Memoria({ payload, settings = {}, renderEvent, ref }: MemoriaProps) {
  const controller = useMemo(() => createTimelineController(payload), [payload]);
  const p = controller.provider;
  const bounds = p.snapshot.bounds;
  // An identical snapshot descriptor can represent a different authorization.
  // Remount paginated children before any rows from the previous scope paint.
  const [session, changeSession] = useState({ provider: p, generation: 0 });
  if (session.provider !== p) changeSession({ provider: p, generation: session.generation + 1 });
  useImperativeHandle(ref, () => controller, [controller]);
  const state = useSyncExternalStore(
    controller.subscribe,
    controller.getState,
    controller.getState,
  );
  const { range, filters: rawFilters } = state;
  const filters = {
    search: rawFilters.search?.trim().toLowerCase() || undefined,
    categories: rawFilters.categories?.length
      ? [...new Set(rawFilters.categories)].sort()
      : undefined,
    tags: rawFilters.tags?.length ? [...new Set(rawFilters.tags)].sort() : undefined,
  };
  const select = (id: string | null) => controller.dispatch({ type: "select", id });
  const container = useRef<HTMLDivElement>(null),
    probe = useRef<HTMLDivElement>(null);
  const [box, resize] = useState({ width: 0, height: 0 });
  const [measurement, update] = useState<{ items: readonly ViewportItem[]; metrics: Size[] }>({
    items: empty,
    metrics: [],
  });
  const { metrics } = measurement;
  useLayoutEffect(() => {
    const root = container.current!;
    const observer = new ResizeObserver(() =>
      resize({ width: root.clientWidth, height: root.clientHeight }),
    );
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  const compact = metrics[0] ?? { width: 240, height: 44 };
  const frame = measure({
    ...box,
    compact,
    orientation: settings.orientation,
    verticalPlacement: settings.verticalPlacement,
    gap: settings.style?.eventGap,
  });
  const weights = settings.scoring?.weights;
  const budgetKey = JSON.stringify([session.generation, range, filters, weights, frame]);
  const [limit, setLimit] = useState<{ key: string; count: number }>();
  const query = {
    range,
    filters,
    maxItems: limit?.key === budgetKey ? limit.count : (frame?.maxItems ?? 1),
    weights,
  };
  const key =
    frame && compact.width && compact.height && metrics.length ? JSON.stringify(query) : "";
  const response = useRequest(p, key, (s) => p.getViewport(query, s));
  const items = response?.value ?? empty;
  const overview = useRequest(p, key && JSON.stringify(filters), (s) =>
    p.getOverview({ maxBuckets: 80, filters }, s),
  );
  const detail = controller.getSelectedEvent();
  const full = createScale(bounds, 1000);
  const [drag, setDrag] = useState<[number, number]>();
  function coordinate(e: React.PointerEvent<SVGSVGElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(1000, ((e.clientX - rect.left) * 1000) / rect.width));
  }
  const focus = normalizeRange(range);
  const min = full.project(focus.start),
    max = full.project(focus.end);
  const accent = settings.style?.accentColor ?? "#08675e";
  const card: CSSProperties = {
    boxSizing: "border-box",
    width: "var(--memoria-card-width, 240px)",
    minHeight: 44,
    display: "block",
    textAlign: "left",
    padding: "4px 9px",
    font: "inherit",
    lineHeight: "17px",
    color: "inherit",
    background: "Canvas",
    overflowWrap: "anywhere",
    border: "1px solid #bacbc7",
    borderRadius: 6,
  };
  const { ticks, eventDates, badgeText } = useMemo(() => timelineCaptions(range), [range]);
  const dates = useMemo(
    () => items.map((item) => (item.kind === "event" ? eventDates(item.event.time) : undefined)),
    [items, eventDates],
  );
  function content(e: EventSummary, index: number, level: "compact" | "expanded") {
    const captions = dates[index]!;
    return renderEvent ? (
      renderEvent(e, level, captions)
    ) : (
      <>
        <strong>{e.title}</strong>
        <br />
        <small>{captions[level]}</small>
        {level === "expanded" && (
          <>
            <div>{e.summary}</div>
            <small style={{ color: accent }}>{e.categories?.join(" · ")}</small>
          </>
        )}
      </>
    );
  }
  const badgeStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 4,
    cursor: "pointer",
    width: "max-content",
    borderRadius: 16,
    background: accent,
    color: "white",
    padding: "5px 7px",
    border: "none",
    font: "13px system-ui",
  };
  const tickStyle: CSSProperties = {
    fontSize: 11,
    whiteSpace: "nowrap",
    width: "max-content",
    lineHeight: "14px",
  };
  const texts = useMemo(
    () => items.map((item) => (item.kind === "event" ? undefined : badgeText(item, bounds))),
    [items, badgeText, bounds],
  );
  function badgeFace(
    item: Exclude<ViewportItem, { kind: "event" }>,
    i: number,
    level: "minimal" | "compact" | "expanded",
  ) {
    const text = texts[i]!;
    const vertical = frame?.vertical;
    return (
      <BadgeCount
        count={item.count}
        kind={item.kind}
        vertical={vertical}
        caption={level === "minimal" ? undefined : vertical ? text.narrow : text.compact}
        time={level === "expanded" ? text.time : undefined}
      />
    );
  }
  // Probe order matches the measured alternatives for each item.
  let offset = 1 + ticks.length;
  const offsets = items.map((item) => {
    const first = offset;
    offset += item.kind === "event" ? 2 : 3;
    return first;
  });
  const markerStyle: CSSProperties = {
    font: "bold 14px/18px monospace",
    width: "max-content",
    whiteSpace: "pre",
  };
  const noteStyle: CSSProperties = {
    font: "11px/14px monospace",
    width: "max-content",
    whiteSpace: "pre",
  };
  const marker = metrics[offset];
  const sample = metrics[offset + 1];
  useLayoutEffect(() => {
    const nodes = Array.from(probe.current!.children);
    function read() {
      const next = nodes.map((n) => ({
        width: Math.ceil(Math.max(n.scrollWidth, n.getBoundingClientRect().width)),
        height: Math.ceil(n.getBoundingClientRect().height),
      }));
      update((old) =>
        old.items === items && JSON.stringify(old.metrics) === JSON.stringify(next)
          ? old
          : { items, metrics: next },
      );
    }
    const observer = new ResizeObserver(read);
    nodes.forEach((n) => observer.observe(n));
    read();
    return () => observer.disconnect();
  }, [items, renderEvent, settings.style, box, range]);
  const previous = useRef<string[]>([]);
  const layout = useMemo(
    () =>
      frame && measurement.items === items
        ? place({
            frame,
            range,
            items,
            complete: p.completeCoverage === true,
            weights,
            spacing: settings.spacing,
            previous: previous.current,
            breakMetrics:
              marker && sample
                ? { symbol: marker, character: { width: sample.width / 10, height: sample.height } }
                : undefined,
            badges: items.map((item, i) => {
              const first = offsets[i]!;
              const minimal = metrics[first];
              if (item.kind === "event" || !minimal) return;
              return { ...minimal, compact: metrics[first + 1], expanded: metrics[first + 2] };
            }),
            sizes: items.map((_, i) => ({
              compact: metrics[offsets[i]!] ?? compact,
              expanded: metrics[offsets[i]! + 1],
            })),
            ticks: ticks.map((t, i) => ({
              ...t,
              ...(metrics[i + 1] ?? { width: 30, height: 14 }),
            })),
          })
        : null,
    [
      measurement,
      p,
      items,
      metrics,
      box,
      range,
      settings.orientation,
      settings.verticalPlacement,
      settings.spacing,
      settings.style?.eventGap,
      weights,
    ],
  );
  useLayoutEffect(() => {
    if (layout?.retryMaxItems && layout.retryMaxItems < query.maxItems) {
      setLimit({ key: budgetKey, count: layout.retryMaxItems });
      return;
    }
    if (layout && items.length) previous.current = layout.labels.map((l) => l.id);
  }, [layout, items, budgetKey, query.maxItems]);
  const listQuery = useMemo(() => ({ range, filters, limit: 20 }), [range, filters]);
  const [list, showList] = useState(false);
  const listToggle = useRef<HTMLElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  function navigate(target?: import("@memoria/core").TimeRange) {
    const result = controller.dispatch(
      target ? { type: "zoomCluster", range: target, source: state } : { type: "returnRange" },
    );
    if (!result.ok) return;
    navigation.current?.focus({ preventScroll: true });
  }
  function openList() {
    const toggle = listToggle.current;
    if (!toggle) return;
    if (!list) toggle.click();
    toggle.focus();
    toggle.scrollIntoView({ block: "nearest" });
  }
  const scope = JSON.stringify([session.generation, range, filters]);
  function draw(f: NonNullable<typeof frame>, result: NonNullable<typeof layout>) {
    const { vertical, axis: a, strip, length } = f;
    const point = (t: number, c: number) => (vertical ? { x: c, y: t } : { x: t, y: c });
    function line(
      start: number,
      left: number,
      end: number,
      right: number,
      dotted = false,
      width = 1,
    ) {
      const from = point(start, left),
        to = point(end, right);
      return (
        <line
          x1={from.x}
          y1={from.y}
          x2={to.x}
          y2={to.y}
          stroke={accent}
          strokeWidth={width}
          strokeDasharray={dotted ? "2 3" : undefined}
        />
      );
    }
    function position(t: number, c: number): CSSProperties {
      const { x, y } = point(t, c);
      return { position: "absolute", left: x, top: y };
    }
    return (
      <>
        <svg width="100%" height="100%" aria-hidden="true">
          {line(0, a, length, a)}
          {result.badges.map((b) => (
            <g key={b.index}>{line(b.anchor, a - 4, b.anchor, a + 4, false, 2)}</g>
          ))}
          {result.labels.map((l) => (
            <g key={l.id}>{line(l.anchor, a, l.center, a + (l.side * strip) / 2)}</g>
          ))}
          {result.marks.map((m) => {
            const c = a + 9 + 9 * m.slot;
            const dot = point(m.anchor, a);
            return (
              <g key={m.index}>
                {m.slot >= 0 && (
                  <>
                    {line(m.anchor, c, m.until, c, false, 2)}
                    {[
                      [m.anchor, m.before, 1],
                      [m.until, m.after, -1],
                    ].map(([t, continuation, dir], i) => (
                      <g key={i}>
                        {line(
                          Number(t),
                          c,
                          Number(t) + (continuation ? Number(dir) * 5 : 0),
                          c - 4,
                        )}
                        {line(
                          Number(t),
                          c,
                          Number(t) + (continuation ? Number(dir) * 5 : 0),
                          c + 4,
                        )}
                      </g>
                    ))}
                  </>
                )}
                {m.startUncertainty &&
                  line(m.startUncertainty.from, a - 6, m.startUncertainty.to, a - 6, true, 3)}
                {m.endUncertainty &&
                  line(m.endUncertainty.from, a - 11, m.endUncertainty.to, a - 11, true, 3)}
                {m.event && (
                  <circle cx={dot.x} cy={dot.y} r={4} fill={accent}>
                    <title>{m.event.title}</title>
                  </circle>
                )}
              </g>
            );
          })}
        </svg>
        {result.ticks.map((t, i) => (
          <span key={i} style={{ ...tickStyle, ...position(t.at, a - strip / 2) }} title={t.date}>
            {ticks.find((v) => v.date === t.date)?.text}
          </span>
        ))}
        {result.breaks.map((b, i) => (
          <div key={i}>
            <span
              aria-hidden="true"
              style={{
                ...markerStyle,
                position: "absolute",
                left: b.marker.x,
                top: b.marker.y,
                background: "Canvas",
                color: accent,
              }}
            >
              {"//"}
            </span>
            <span
              style={{
                ...noteStyle,
                position: "absolute",
                left: b.note.x,
                top: b.note.y,
                color: accent,
              }}
              title={b.dates.join(" – ")}
            >
              {b.boundaries}
              <br />
              {b.duration}
            </span>
          </div>
        ))}
        {result.marks.map((m) => {
          const item = m.item;
          if (item.kind === "event") {
            const l = result.labels.find((l) => l.index === m.index);
            const captions = dates[m.index]!;
            if (!l) {
              // Keep the same key and native control when a resize hides the card.
              const center = Math.max(12, Math.min(length - 12, m.anchor));
              return (
                <button
                  key={"event:" + item.event.id}
                  type="button"
                  aria-label={item.event.title + " · " + captions.full}
                  style={{
                    ...position(center, a),
                    transform: "translate(-50%,-50%)",
                    width: 24,
                    height: 24,
                    border: "none",
                    padding: 0,
                    background: "transparent",
                    borderRadius: "50%",
                    outlineOffset: -2,
                    cursor: "pointer",
                  }}
                  onClick={() => select(item.event.id)}
                />
              );
            }
            return (
              <button
                key={"event:" + item.event.id}
                type="button"
                data-detail={l.detail}
                aria-description={captions.full !== captions[l.detail] ? captions.full : undefined}
                style={{ ...card, position: "absolute", top: l.y, left: l.x, cursor: "pointer" }}
                onClick={() => select(item.event.id)}
              >
                {content(item.event, m.index, l.detail)}
              </button>
            );
          }
          const badge = result.badges.find((b) => b.index === m.index);
          if (!badge) return null;
          const style: CSSProperties = {
            ...badgeStyle,
            ...position(badge.at + badge.span / 2, a),
            transform: "translate(-50%,-50%)",
          };
          const face = badgeFace(item, m.index, badge.detail);
          const text = texts[m.index]!;
          return text.action === "members" ? (
            <Group
              key={"group:" + scope + text.start}
              provider={p}
              text={text}
              range={range}
              filters={filters}
              select={select}
              face={face}
              style={style}
            />
          ) : (
            <Cluster
              key={JSON.stringify([scope, m.index, item.range, item.count, item.uncertainCoverage])}
              face={face}
              text={text}
              style={style}
              zoom={text.target ? () => navigate(text.target) : undefined}
              openList={openList}
            />
          );
        })}
      </>
    );
  }
  return (
    <section
      style={{
        fontSize: settings.style?.labelSize ?? 14,
        overflowWrap: "anywhere",
        colorScheme:
          settings.theme === "dark" ? "dark" : settings.theme === "light" ? "light" : "normal",
      }}
    >
      {settings.controls?.search !== false && (
        <input
          type="search"
          aria-label="Search events"
          placeholder="Search events"
          style={{ maxWidth: "100%", padding: 7 }}
          value={rawFilters.search ?? ""}
          onChange={(e) =>
            controller.dispatch({
              type: "filter",
              filters: { ...rawFilters, search: e.target.value },
            })
          }
        />
      )}
      <div ref={navigation} tabIndex={-1} role="group" aria-label="Timeline navigation">
        {controller.canReturn() && (
          <button
            type="button"
            onClick={() => navigate()}
            style={{ marginTop: 8, padding: "6px 10px" }}
          >
            ← Previous range
          </button>
        )}
        <span
          role="status"
          style={{
            position: "absolute",
            width: 1,
            height: 1,
            overflow: "hidden",
            clipPath: "inset(50%)",
          }}
        >
          Showing {range.start} until {range.end}
        </span>
      </div>
      {settings.controls?.overview !== false && (
        <div aria-label="Overview" style={{ margin: "15px 0" }}>
          <svg
            style={{ cursor: "crosshair", touchAction: "pan-y" }}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              const x = coordinate(e);
              setDrag([x, x]);
            }}
            onPointerMove={(e) => {
              if (drag && e.isPrimary) setDrag([drag[0], coordinate(e)]);
            }}
            onPointerCancel={() => setDrag(undefined)}
            onPointerUp={(e) => {
              if (!drag || !e.isPrimary) return;
              const x = coordinate(e);
              setDrag(undefined);
              const start = full.invert(Math.min(x, drag[0])),
                end = full.invert(Math.max(x, drag[0]));
              if (start < end)
                controller.dispatch({
                  type: "brush",
                  range: { start: formatInstant(start), end: formatInstant(end) },
                });
            }}
            viewBox="0 0 1000 45"
            preserveAspectRatio="none"
            width="100%"
            height="45"
          >
            {overview?.value?.buckets.map((b, i, all) => {
              const r = normalizeRange(b.range),
                h = (40 * b.count) / Math.max(1, ...all.map((b) => b.count));
              return (
                <rect
                  key={i}
                  x={full.project(r.start)}
                  y={44 - h}
                  width={full.project(r.end) - full.project(r.start)}
                  height={h}
                  fill={accent}
                />
              );
            })}
            <rect
              x={drag ? Math.min(...drag) : min}
              width={drag ? Math.abs(drag[1] - drag[0]) : max - min}
              height="45"
              fill={accent}
              fillOpacity=".13"
              stroke={accent}
            />
          </svg>
          {(["start", "end"] as const).map((side) => (
            <label key={side} style={{ display: "inline-grid", width: "50%" }}>
              {range[side]}
              <input
                type="range"
                aria-label={"Brush " + side}
                min={0}
                max={1000}
                step="any"
                style={{ width: "95%", accentColor: accent }}
                value={side === "start" ? min : max}
                onChange={(e) =>
                  controller.dispatch({
                    type: "brush",
                    range: { ...range, [side]: formatInstant(full.invert(+e.target.value)) },
                  })
                }
              />
            </label>
          ))}
        </div>
      )}
      <div
        ref={container}
        data-budget={frame ? query.maxItems : undefined}
        data-orientation={frame?.vertical ? "vertical" : "horizontal"}
        style={{ height: "var(--memoria-height, 640px)", position: "relative", overflow: "hidden" }}
      >
        <div
          ref={probe}
          inert
          aria-hidden="true"
          style={{
            position: "absolute",
            visibility: "hidden",
            width: "max-content",
            pointerEvents: "none",
          }}
        >
          <div style={card}>
            Title
            <br />
            <small>Date</small>
          </div>
          {ticks.map((t, i) => (
            <div key={i} style={tickStyle}>
              {t.text}
            </div>
          ))}
          {items.flatMap((item, i) =>
            item.kind === "event"
              ? (["compact", "expanded"] as const).map((level) => (
                  <div style={card} key={i + level}>
                    {content(item.event, i, level)}
                  </div>
                ))
              : (["minimal", "compact", "expanded"] as const).map((level) => (
                  <div style={badgeStyle} key={i + level}>
                    {badgeFace(item, i, level)}
                  </div>
                )),
          )}
          <div style={markerStyle}>{"//"}</div>
          <div style={noteStyle}>0000000000</div>
        </div>
        <SharedScope>{frame && layout && draw(frame, layout)}</SharedScope>
      </div>
      {layout && layout.overflow.length > 0 && (
        <p>
          {new Set(layout.overflow.flatMap((o) => o.indices)).size} more overlapping durations in
          the event list
        </p>
      )}
      {response?.error && <p role="alert">{response.error}</p>}
      {detail && (
        <article>
          <h3>{detail.title}</h3>
          <p>{formatEventTime(detail.time, "expanded")}</p>
          <p>{detail.summary}</p>
          <p>{detail.significance}</p>
          <p>{detail.categories?.join(", ")}</p>
          <p>{detail.tags?.join(", ")}</p>
          <p>{detail.entities?.join(", ")}</p>
          {detail.observations?.map((o, i) => (
            <p key={i}>
              {o.source} · {o.observedAt} · {o.metric} {o.value}
            </p>
          ))}
          {detail.metadata && (
            <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(detail.metadata, null, 2)}</pre>
          )}
          {detail.citations?.map((c) => (
            <a key={c.url} href={c.url}>
              {c.title ?? c.url}
            </a>
          ))}
          <button type="button" onClick={() => select(null)}>
            Close details
          </button>
        </article>
      )}
      <details onToggle={(e) => showList(e.currentTarget.open)}>
        <summary ref={listToggle}>Chronological event list</summary>
        {list && frame && <Members key={scope} provider={p} query={listQuery} select={select} />}
      </details>
    </section>
  );
}
function Group({
  text,
  range,
  filters,
  provider,
  select,
  style,
  face,
}: {
  text: Extract<BadgeText, { action: "members" }>;
  filters: import("@memoria/core").Filters;
  range: import("@memoria/core").TimeRange;
  provider: EventProvider;
  select: (id: string) => void;
  style: CSSProperties;
  face: ReactNode;
}) {
  const { start } = text;
  const query = useMemo(
    () => ({ exactStart: start, range, filters, limit: 10 }),
    [start, range, filters],
  );
  return (
    <Shared start={start} face={face} style={style} label={text.label}>
      {(close) => (
        <>
          <strong>{text.title}</strong>
          <time
            style={{ display: "block", marginTop: 3, overflowWrap: "anywhere" }}
            dateTime={start}
          >
            {start}
          </time>
          <Members
            provider={provider}
            query={query}
            select={(id) => {
              close();
              select(id);
            }}
          />
        </>
      )}
    </Shared>
  );
}

function Cluster({
  zoom,
  openList,
  text,
  style,
  face,
}: {
  zoom?: () => void;
  openList: () => void;
  text: Exclude<BadgeText, { action: "members" }>;
  style: CSSProperties;
  face: ReactNode;
}) {
  const caption = text.preview;
  return (
    <Shared face={face} style={{ ...style, borderRadius: 4 }} activate={zoom} label={text.label}>
      {(close) => (
        <>
          <strong>{caption.title}</strong>
          <div style={{ margin: "6px 0", overflowWrap: "anywhere" }}>
            <div>{caption.from}</div>
            <div>{caption.until}</div>
          </div>
          <small>
            {caption.duration}
            {caption.uncertainty && " · " + caption.uncertainty}
          </small>
          {!zoom && <p>This interval cannot be narrowed further.</p>}
          <button
            type="button"
            style={{ display: "block", marginTop: 10, padding: "6px 10px" }}
            onClick={() => {
              close();
              if (zoom) zoom();
              else openList();
            }}
          >
            {text.actionLabel}
          </button>
        </>
      )}
    </Shared>
  );
}
