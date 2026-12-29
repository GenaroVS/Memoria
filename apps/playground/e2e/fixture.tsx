import { createRoot } from "react-dom/client";
import { createRef } from "react";
import {
  createMemoryProvider,
  type EventProvider,
  type EventDataset,
  type TimelineController,
} from "@memoria/core";
import { Memoria } from "@memoria/renderer/react";
const root = createRoot(document.getElementById("root")!);
const ref = createRef<TimelineController>();
const dataset: EventDataset = {
  datasetId: "fixture",
  version: "1",
  bounds: { start: "1900", end: "2000" },
  events: location.search.includes("wording")
    ? [
        {
          id: "a",
          title: "Harbor survey",
          summary: "One visit",
          time: { start: { earliest: "1921", latest: "1925" } },
        },
        {
          id: "b",
          title: "Harbor survey",
          summary: "Ongoing work",
          time: { start: "1921", end: "1925" },
        },
      ]
    : Array.from({ length: 44 }, (_, i) => ({
        id: String(i),
        title: "Record " + i,
        time: { start: 1900 + 4 * Math.floor(i / 2) + "-01-01T00:00Z" },
      })),
};
const old = createMemoryProvider(dataset);
const restricted = createMemoryProvider({ ...dataset, events: dataset.events.slice(0, 1) });
let release!: () => void;
const pending = new Promise<void>((resolve) => (release = resolve));
let calls = 0;
const delayed: EventProvider = {
  ...old,
  async getPage(q) {
    if (++calls === 3) await pending;
    return old.getPage(q);
  },
};
const failed: EventProvider = {
  ...restricted,
  async getPage() {
    return { ok: false, code: "forbidden", message: "Forbidden" };
  },
};
const dates: EventDataset = {
  ...dataset,
  events: [
    {
      id: "span",
      title: "Span",
      time: {
        start: { earliest: "1899", latest: "1902" },
        end: { earliest: "1990", latest: "2002" },
      },
    },
  ],
};
const precision: EventDataset = {
  ...dataset,
  bounds: { start: "1800", end: "2100" },
  events: [
    {
      id: "century",
      title: "Century",
      summary: "details",
      time: { start: { value: "1900", precision: "century" } },
    },
    {
      id: "period",
      title: "Period",
      summary: "details",
      time: { start: "2001", end: { value: "2010", approximate: true } },
    },
  ],
};
const surveys: EventDataset = {
  ...dataset,
  events: [
    { id: "short", title: "Harbor survey", time: { start: "1921-01-01T00:00Z", end: "1922" } },
    { id: "long", title: "Harbor survey", time: { start: "1921-01-01T01:00+01:00", end: "1925" } },
  ],
};
const landing: EventDataset = {
  ...dataset,
  events: [
    {
      id: "landing",
      title: "Lunar landing",
      time: { start: "1969-07-20T16:17:40.12-04:00" },
      summary: "Touchdown",
    },
  ],
};
const sources = {
  landing,
  surveys,
  precision,
  old: delayed,
  restricted,
  failed,
  static: dataset,
  dates,
};
function mount(source: keyof typeof sources) {
  root.render(
    <Memoria
      ref={ref}
      payload={sources[source]}
      renderEvent={
        location.search.includes("custom")
          ? (event, level, dates) => (
              <span>
                {event.title}
                <br />
                {dates[level]}
                {level === "expanded" && <em style={{ display: "block" }}>{event.summary}</em>}
              </span>
            )
          : undefined
      }
      settings={{ orientation: location.search.includes("ticks") ? "horizontal" : "vertical" }}
    />,
  );
}
Object.assign(window, { mount, ref, release });
const params = new URLSearchParams(location.search);
if (params.has("badges")) {
  const provider: EventProvider = {
    ...old,
    completeCoverage: false,
    async getViewport(query) {
      if (params.has("delayZoom") && query.range.start.startsWith("192")) {
        document.body.dataset.pending = "true";
        await pending;
        document.body.dataset.pending = "false";
      }
      if (params.has("nested") && query.range.start.startsWith("192"))
        return {
          ok: true,
          value: [{ kind: "cluster", count: 2, range: { start: "1922", end: "1924" } }],
        };
      return {
        ok: true,
        value: [
          {
            kind: "group",
            start: params.has("sparse") ? "1960-01-01T00:00:00.000Z" : "1912-01-01T00:00:00.000Z",
            count: 2,
            range: params.has("sparse")
              ? { start: "1960", end: "1960-01-01T00:00:00.001Z" }
              : { start: "1912", end: "1912-01-01T00:00:00.001Z" },
          },
          {
            kind: "cluster",
            count: 2,
            range: { start: "1920", end: "1930" },
            uncertainCoverage: true,
          },
        ],
      };
    },
    async getPage(query) {
      document.body.dataset.calls = String(Number(document.body.dataset.calls ?? 0) + 1);
      return old.getPage(query);
    },
  };
  root.render(<Memoria ref={ref} payload={provider} />);
} else if (params.has("pages")) {
  const base = params.has("group")
    ? createMemoryProvider({
        ...dataset,
        events: dataset.events
          .slice(0, 20)
          .map((e) => ({ ...e, time: { start: "1900-01-01T00:00Z" } })),
      })
    : old;
  let requests = 0;
  const provider: EventProvider = {
    ...base,
    async getPage(query) {
      document.body.dataset.calls = String(++requests);
      if (requests === Number(params.get("fail"))) {
        if (params.has("reject")) throw Error("offline");
        return { ok: false, code: "unavailable", message: "Unavailable" };
      }
      if (params.has("delayRetry") && requests === 3) {
        document.body.dataset.retryStart = query.exactStart;
        await pending;
        document.body.dataset.retryDone = "true";
      }
      return base.getPage(query);
    },
  };
  root.render(<Memoria ref={ref} payload={provider} />);
} else if (params.has("pair")) {
  root.render(
    <>
      <Memoria ref={ref} payload={dataset} settings={{ orientation: "vertical" }} />
      <Memoria payload={dataset} settings={{ orientation: "vertical" }} />
    </>,
  );
} else mount("static");
