import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  formatEventTime,
  type EventProvider,
  type PageQuery,
  type TimelineEvent,
} from "@memoria/core";
export type MembersProps = {
  provider: EventProvider;
  query: PageQuery;
  select: (id: string) => void;
};
export function Members({ provider, query, select }: MembersProps) {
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
          <span>{e.title}</span>
          <small style={{ display: "block", marginTop: 3, fontSize: "0.92em" }}>
            {formatEventTime(e.time, "expanded")}
          </small>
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
