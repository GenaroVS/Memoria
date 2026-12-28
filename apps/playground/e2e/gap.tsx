import { createRoot } from "react-dom/client";
import { Memoria } from "@memoria/renderer/react";
const starts = [
  "1900",
  "1902",
  "1904",
  "1906",
  ...["00", "01"].flatMap((minute) => Array(2).fill("1999-01-01T00:" + minute + "Z")),
];
createRoot(document.getElementById("root")!).render(
  <Memoria
    payload={{
      datasetId: "survey",
      version: "1",
      bounds: { start: "1900", end: "2000" },
      events: starts.map((start, i) => ({ id: String(i), title: "Survey " + i, time: { start } })),
    }}
  />,
);
