import { createMemoryProvider, type ProviderResult } from "@memoria/core";
import { generate, type Distribution } from "./data.ts";
import { createHash } from "node:crypto";
const events = Number(process.argv[2]);
const distribution = process.argv[3] as Distribution;
function heap() {
  global.gc!();
  return process.memoryUsage().heapUsed;
}
const base = heap();
const input = generate({
  events,
  distribution,
  seed: 42,
  categories: distribution === "dominant" ? 10000 : 20,
  durations: 0.1,
  uncertainty: 0.05,
  scored: 0.8,
  start: "2000-01-01",
  end: "2020-01-01",
});
const loaded = heap();
const t = performance.now();
const p = createMemoryProvider(input);
const init = performance.now() - t;
const ready = heap();
const times: Record<string, number[]> = {};
const digest = createHash("sha256");
async function run<T>(key: string, fn: () => ProviderResult<T>) {
  const t = performance.now();
  const r = await fn();
  (times[key] ??= []).push(performance.now() - t);
  if (!r.ok) throw Error(r.code);
  digest.update(JSON.stringify(r.value));
  return r.value;
}
const filters = { categories: ["topic-0"] };
const range = { start: "2000-01-01", end: "2000-01-02" };
for (let i = 0; i < 3; i++) {
  const maxBuckets = 64 + i;
  await run("cold", () => p.getOverview({ maxBuckets }));
  await run("warm", () => p.getOverview({ maxBuckets }));
  await run("filtered", () => p.getOverview({ maxBuckets, filters }));
  await run("narrow", () => p.getViewport({ range, maxItems: 40 }));
  await run("wide", () => p.getViewport({ range: p.snapshot.bounds, maxItems: 40 }));
}
const page = await run("page", () => p.getPage({ limit: 20, filters }));
await run("page", () => p.getPage({ limit: 20, filters, cursor: page.nextCursor }));
await run("detail", () => p.getEvent("0"));
const used = process.memoryUsage().heapUsed;
const retained = heap();
console.log(
  JSON.stringify({
    events,
    distribution,
    init,
    input: loaded - base,
    snapshot: ready - loaded,
    query: used - ready,
    cache: retained - ready,
    peak: process.resourceUsage().maxRSS * 1024,
    times,
    digest: digest.digest("hex"),
  }),
);
if (input.events.length !== events || p.issues.length) throw Error("Invalid input");
