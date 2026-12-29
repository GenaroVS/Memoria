import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

type Owner = { id: string; hasFocus: () => boolean };
const ActiveBadge = createContext<[Owner | null, Dispatch<SetStateAction<Owner | null>>] | null>(
  null,
);
export function SharedScope({ children }: { children: ReactNode }) {
  const state = useState<Owner | null>(null);
  return <ActiveBadge.Provider value={state}>{children}</ActiveBadge.Provider>;
}
function useActiveBadge() {
  const group = useContext(ActiveBadge);
  if (!group) throw new Error("Shared must be rendered inside SharedScope");
  return group;
}

export function BadgeCount({
  kind,
  count,
  caption,
  time,
  vertical,
}: {
  kind: "group" | "cluster";
  count: number;
  caption?: string;
  time?: string;
  vertical?: boolean;
}) {
  return (
    <span
      data-caption={time ? "expanded" : caption ? "compact" : "minimal"}
      style={{
        display: "flex",
        alignItems: "center",
        flexDirection: vertical ? "column" : "row",
        gap: vertical ? 1 : 4,
        whiteSpace: "nowrap",
        lineHeight: "18px",
      }}
    >
      <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <svg
          aria-hidden="true"
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        >
          {kind === "group" ? (
            <path d="M1 5 8 1.5 15 5 8 8.5Z M1 8 8 11.5 15 8 M1 11 8 14.5 15 11" />
          ) : (
            <path d="M4 2H1.5V14H4 M12 2H14.5V14H12 M2 8H14" />
          )}
        </svg>
        <span data-count="">{count}</span>
      </span>
      {caption && <span style={{ fontSize: vertical ? 12 : 13 }}>{caption}</span>}
      {time && (
        <span
          style={{
            display: "block",
            fontSize: 12,
            maxWidth: vertical ? 56 : undefined,
            whiteSpace: vertical ? "normal" : "nowrap",
            overflowWrap: "normal",
          }}
        >
          {vertical ? "" : "· "}
          {time}
        </span>
      )}
    </span>
  );
}

export function Shared({
  face,
  style,
  start,
  label,
  children,
  activate,
}: {
  face: ReactNode;
  style: CSSProperties;
  start?: string;
  label: string;
  activate?: () => void;
  children: (close: () => void) => ReactNode;
}) {
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [active, setActive] = useActiveBadge();
  const id = useId();
  const open = active?.id === id;

  function hasFocus() {
    return (
      button.current === document.activeElement || !!panel.current?.contains(document.activeElement)
    );
  }
  function hasPointer() {
    return button.current?.matches(":hover") || panel.current?.matches(":hover");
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
      if (!hasFocus() && !hasPointer()) dismiss();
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
    const anchor = button.current!;
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.defaultPrevented || e.repeat) return;
      if (e.currentTarget === document && !hasPointer()) return;
      e.preventDefault();
      close();
    }
    // The focused badge handles Escape before a hover preview in another timeline.
    anchor.addEventListener("keydown", escape);
    el.addEventListener("keydown", escape);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      observer.disconnect();
      el.hidePopover();
      document.removeEventListener("pointerdown", outside);
      anchor.removeEventListener("keydown", escape);
      el.removeEventListener("keydown", escape);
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
        data-start={start}
        data-badge={start ? "group" : "cluster"}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onPointerEnter={hover}
        onPointerLeave={leave}
        onFocus={enter}
        onBlur={leave}
        onClick={(e) => {
          // A touch tap inspects first. The preview has its own explicit action.
          if (activate && (e.nativeEvent as PointerEvent).pointerType !== "touch") activate();
          else enter();
        }}
        onKeyDown={(e) => {
          if (activate && e.key !== "ArrowDown") return;
          if (["Enter", "ArrowDown", " "].includes(e.key)) {
            e.preventDefault();
            enter();
            requestAnimationFrame(() =>
              (panel.current?.querySelector("button") ?? panel.current)?.focus(),
            );
          }
        }}
      >
        {face}
      </button>
      {open && (
        <div
          ref={panel}
          popover="manual"
          role="dialog"
          tabIndex={-1}
          aria-label={label}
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
          {children(close)}
        </div>
      )}
    </>
  );
}
