import {
  createContext,
  useContext,
  useId,
  type ReactNode,
  type Dispatch,
  type SetStateAction,
} from "react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { EventProvider, PageQuery, TimelineEvent } from "@memoria/core";
type Props = { provider: EventProvider; query: PageQuery; select: (id: string) => void };
export function Members({ provider, query, select }: Props) {
  const [events, set] = useState<TimelineEvent[]>([]);
  const [loading, busy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const resume = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (resume.current === undefined || events.length <= resume.current) return;
    list.current?.querySelectorAll("button")[resume.current]?.focus();
    resume.current = undefined;
  }, [events]);
  const [cursor, more] = useState<string>();
  const [next, offer] = useState<string>();
  const [error, fail] = useState("");
  useEffect(() => {
    const a = new AbortController();
    busy(true);
    provider.getPage({ ...query, cursor }, a.signal).then(
      (r) => {
        if (a.signal.aborted) return;
        busy(false);
        if (!r.ok) return fail(r.message);
        set((old) => (cursor ? [...old, ...r.value.events] : [...r.value.events]));
        offer(r.value.nextCursor);
      },
      () => {
        if (!a.signal.aborted) {
          busy(false);
          fail("Unavailable");
        }
      },
    );
    return () => a.abort();
  }, [provider, query, cursor]);
  return (
    <div ref={list} aria-busy={loading}>
      {events.map((e) => (
        <button
          key={e.id}
          type="button"
          style={{
            display: "block",
            width: "100%",
            padding: 9,
            textAlign: "left",
            color: "inherit",
            background: "transparent",
            border: "none",
            cursor: "pointer",
            overflowWrap: "anywhere",
          }}
          onClick={() => select(e.id)}
        >
          {e.title}
        </button>
      ))}
      {next && (
        <button
          type="button"
          aria-disabled={loading}
          onClick={() => {
            if (!loading) {
              resume.current = events.length;
              more(next);
            }
          }}
        >
          Load more
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
type Owner = { id: string; hasFocus: () => boolean };
const ActiveGroup = createContext<[Owner | null, Dispatch<SetStateAction<Owner | null>>] | null>(
  null,
);
export function SharedScope({ children }: { children: ReactNode }) {
  const state = useState<Owner | null>(null);
  return <ActiveGroup.Provider value={state}>{children}</ActiveGroup.Provider>;
}
export function Shared({
  style,
  count,
  ...props
}: Props & { style: CSSProperties; count: number }) {
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [active, setActive] = useContext(ActiveGroup)!;
  const id = useId();
  const open = active?.id === id;
  function hasFocus() {
    return (
      button.current === document.activeElement || !!panel.current?.contains(document.activeElement)
    );
  }
  function dismiss() {
    setActive((owner) => (owner?.id === id ? null : owner));
  }
  function hover() {
    if (!open && active?.hasFocus()) return;
    enter();
  }
  const timer = useRef<number>(0),
    restoring = useRef(false);
  function enter() {
    clearTimeout(timer.current);
    if (!restoring.current && !open) setActive({ id, hasFocus });
  }
  function leave() {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!hasFocus()) dismiss();
    }, 300);
  }
  function close() {
    clearTimeout(timer.current);
    restoring.current = true;
    button.current?.focus({ preventScroll: true });
    restoring.current = false;
    dismiss();
  }
  useLayoutEffect(
    () => () => {
      clearTimeout(timer.current);
      dismiss();
    },
    [id],
  );
  useLayoutEffect(() => {
    if (!open) return;
    const el = panel.current!;
    el.showPopover();
    function position() {
      const rect = button.current!.getBoundingClientRect();
      el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, rect.left)) + "px";
      el.style.top =
        Math.max(
          8,
          Math.min(
            innerHeight - el.offsetHeight - 8,
            rect.bottom + 3 + el.offsetHeight <= innerHeight
              ? rect.bottom + 3
              : rect.top - el.offsetHeight - 3,
          ),
        ) + "px";
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(el);
    function outside(e: Event) {
      if (!el.contains(e.target as Node) && !button.current?.contains(e.target as Node)) dismiss();
    }
    function escape(e: KeyboardEvent) {
      if (e.key === "Escape") close();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      el.hidePopover();
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      clearTimeout(timer.current);
    };
  }, [open]);
  return (
    <>
      <button
        type="button"
        ref={button}
        style={style}
        data-start={props.query.exactStart}
        aria-label={count + " simultaneous events"}
        aria-expanded={open}
        aria-haspopup="dialog"
        onPointerEnter={hover}
        onPointerLeave={leave}
        onFocus={enter}
        onBlur={leave}
        onClick={enter}
        onKeyDown={(e) => {
          if (["Enter", "ArrowDown", " "].includes(e.key)) {
            e.preventDefault();
            enter();
            requestAnimationFrame(() =>
              (panel.current?.querySelector("button") ?? panel.current)?.focus(),
            );
          }
        }}
      >
        {count}
      </button>
      {open && (
        <div
          ref={panel}
          popover="manual"
          role="dialog"
          tabIndex={-1}
          aria-label="Simultaneous events"
          onPointerEnter={enter}
          onPointerLeave={leave}
          onFocus={enter}
          onBlur={leave}
          style={{
            position: "fixed",
            margin: 0,
            inset: "auto",
            padding: 10,
            width: "min(290px, 100vw - 16px)",
            boxSizing: "border-box",
            maxHeight: "min(330px, 100dvh - 16px)",
            overflow: "auto",
            overscrollBehavior: "contain",
            border: "1px solid #aab9b7",
            borderRadius: 10,
            boxShadow: "0 10px 40px #102f3633",
          }}
        >
          <strong>{count} simultaneous events</strong>
          <Members
            {...props}
            select={(id) => {
              close();
              props.select(id);
            }}
          />
        </div>
      )}
    </>
  );
}
