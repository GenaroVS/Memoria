import { createMemoryProvider, type EventProvider } from "@memoria/core";
import { createRoot } from "react-dom/client";
import { useState } from "react";
import { Memoria, type TimelineSettings } from "@memoria/renderer/react";
import "./style.css";
const payload = {
  datasetId: "field-notes",
  version: "1",
  bounds: { start: "1900", end: "2000" },
  events: [
    {
      id: "survey",
      title: "First coastal survey",
      time: { start: "1905" },
      summary: "The team charts the northern shore.",
      categories: ["Cartography"],
    },
    {
      id: "record",
      title: "Tide records",
      time: { start: "1916", end: "1940" },
      summary: "Daily readings from the harbor.",
    },
    {
      id: "bird",
      title: "First nesting pair reported",
      time: { start: { earliest: "1921", latest: "1925" } },
    },
    ...Array.from({ length: 30 }, (_, i) => ({
      id: "note-" + String(i + 1).padStart(2, "0"),
      title: "Observation " + (i + 1),
      time: { start: "1948-05-10T12:00Z" },
      summary: "Field station log, entry " + (i + 1),
    })),
    {
      id: "station",
      title: "Weather station opens",
      time: { start: "1962" },
      summary: "Year-round monitoring begins.",
    },
    {
      id: "map",
      title: "Aerial mapping of the outer islands and tidal channels",
      time: { start: { value: "1978", approximate: true } },
    },
    {
      id: "reserve",
      title: "Marine reserve established",
      time: { start: "1995" },
      categories: ["Conservation"],
    },
  ],
};
const options = new URLSearchParams(location.search);
function delayedProvider(): EventProvider {
  const base = createMemoryProvider(payload);
  return {
    ...base,
    async getViewport(query) {
      await new Promise((resolve) =>
        setTimeout(resolve, query.filters?.search === "survey" ? 400 : 25),
      );
      return structuredClone(await base.getViewport(query));
    },
  };
}
const source = options.has("remote") ? delayedProvider() : payload;
function Playground() {
  const [hidden, hide] = useState(options.has("hidden"));
  const [orientation, set] = useState<TimelineSettings["orientation"]>("auto");
  const [placement, side] = useState<TimelineSettings["verticalPlacement"]>("both");
  const [custom, toggle] = useState(false);
  return (
    <main>
      <h1>Memoria playground</h1>
      <header>
        <h2>Coastal field notes</h2>
        <select
          aria-label="Orientation"
          value={orientation}
          onChange={(e) => set(e.target.value as typeof orientation)}
        >
          <option value="auto">Auto</option>
          <option value="horizontal">Horizontal</option>
          <option value="vertical">Vertical</option>
        </select>
        <select
          aria-label="Vertical placement"
          value={placement}
          onChange={(e) => side(e.target.value as typeof placement)}
        >
          <option value="both">Both sides</option>
          <option value="left">Left</option>
          <option value="right">Right</option>
        </select>
        <label>
          <input type="checkbox" checked={custom} onChange={() => toggle(!custom)} /> Custom cards
        </label>
      </header>
      {hidden && <button onClick={() => hide(false)}>Show timeline</button>}
      <div hidden={hidden}>
        <Memoria
          payload={source}
          settings={{ orientation, verticalPlacement: placement }}
          renderEvent={
            custom
              ? (e, level) => (
                  <div style={{ padding: 6, fontFamily: "Georgia" }}>
                    <strong>{e.title}</strong>
                    <div>
                      {typeof e.time.start === "string"
                        ? e.time.start
                        : (e.time.start.value ?? e.time.start.earliest)}
                      {e.time.end ? " – " + e.time.end : ""}
                    </div>
                    {level === "expanded" && (
                      <em>
                        {e.summary} {e.categories?.join(", ")}
                      </em>
                    )}
                  </div>
                )
              : undefined
          }
        />
      </div>
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<Playground />);
