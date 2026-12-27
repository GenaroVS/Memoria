import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { EventProvider, PageQuery, TimelineEvent } from "@memoria/core";
type Props = { provider: EventProvider; query: PageQuery; select: (id: string) => void };
export function Members({ provider, query, select }: Props) {
  const [events, set] = useState<TimelineEvent[]>([]);
  // The parent key identifies a traversal. Equivalent rerenders keep this
  // original query and never replay the last successful page.
  const [initialQuery] = useState(query);
  type PageState =
    | { status: "loading"; cursor?: string }
    | { status: "failed"; cursor?: string; message: string; retryable: boolean }
    | { status: "ready"; cursor: string }
    | { status: "complete" };
  const [page, changePage] = useState<PageState>({ status: "loading" });
  const loading = page.status === "loading";
  const list = useRef<HTMLDivElement>(null);
  const resume = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (resume.current === undefined || events.length <= resume.current) return;
    list.current?.querySelectorAll("button")[resume.current]?.focus();
    resume.current = undefined;
  }, [events]);
  useEffect(() => {
    if (page.status !== "loading") return;
    const { cursor } = page;
    const a = new AbortController();
    function fail(message: string, retryable = true) {
      if (!a.signal.aborted) changePage({ status: "failed", cursor, message, retryable });
    }
    provider.getPage({ ...initialQuery, cursor }, a.signal).then(
      (result) => {
        if (a.signal.aborted) return;
        if (!result.ok) return fail(result.message, result.code === "unavailable");
        const { events: rows, nextCursor } = result.value;
        set((old) => [...old, ...rows]);
        changePage(nextCursor ? { status: "ready", cursor: nextCursor } : { status: "complete" });
      },
      () => fail("Unavailable"),
    );
    return () => a.abort();
  }, [provider, initialQuery, page]);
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
      {page.status === "failed" && <p role="alert">{page.message}</p>}
      {(page.status === "ready" || (page.status === "failed" && page.retryable)) && (
        <button
          type="button"
          onClick={() => {
            resume.current = events.length;
            changePage({ status: "loading", cursor: page.cursor });
          }}
        >
          {page.status === "failed" ? "Retry" : "Load more"}
        </button>
      )}
    </div>
  );
}
export function Shared({
  style,
  count,
  ...props
}: Props & { style: CSSProperties; count: number }) {
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [open, show] = useState(false);
  const timer = useRef<number>(0),
    restoring = useRef(false);
  function enter() {
    clearTimeout(timer.current);
    if (!restoring.current) show(true);
  }
  function leave() {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (
        !panel.current?.contains(document.activeElement) &&
        document.activeElement !== button.current
      )
        show(false);
    }, 300);
  }
  function close() {
    clearTimeout(timer.current);
    restoring.current = true;
    button.current?.focus({ preventScroll: true });
    restoring.current = false;
    show(false);
  }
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
      if (!el.contains(e.target as Node) && !button.current?.contains(e.target as Node))
        show(false);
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
        onPointerEnter={enter}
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
