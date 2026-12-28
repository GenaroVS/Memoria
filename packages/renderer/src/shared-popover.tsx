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
import { Members, type MembersProps } from "./members.js";

type Owner = { id: string; hasFocus: () => boolean };
const ActiveGroup = createContext<[Owner | null, Dispatch<SetStateAction<Owner | null>>] | null>(
  null,
);
export function SharedScope({ children }: { children: ReactNode }) {
  const state = useState<Owner | null>(null);
  return <ActiveGroup.Provider value={state}>{children}</ActiveGroup.Provider>;
}
function useActiveGroup() {
  const group = useContext(ActiveGroup);
  if (!group) throw new Error("Shared must be rendered inside SharedScope");
  return group;
}

export function Shared({
  style,
  count,
  ...props
}: MembersProps & { query: { exactStart: string }; style: CSSProperties; count: number }) {
  const button = useRef<HTMLButtonElement>(null),
    panel = useRef<HTMLDivElement>(null);
  const [active, setActive] = useActiveGroup();
  const id = useId();
  const open = active?.id === id;
  const start = props.query.exactStart;
  const label = count + " simultaneous events at " + start;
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
    // The focused group handles Escape before a hover preview in another timeline.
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
        data-start={props.query.exactStart}
        aria-label={label}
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
          <strong>{count} simultaneous events</strong>
          <time
            style={{ display: "block", marginTop: 3, overflowWrap: "anywhere" }}
            dateTime={start}
          >
            {start}
          </time>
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
