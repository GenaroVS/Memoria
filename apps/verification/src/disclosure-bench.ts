import { cpus } from "node:os";
import { createMemoryProvider, type PreparedDisclosure } from "@memoria/core";
import { fixture, scenarios } from "./disclosure-fixtures.ts";
import { progressive } from "./progressive.ts";

function coverage(stream: PreparedDisclosure, threshold: number) {
  const c = stream.candidates;
  const first = c[0]!.start;
  const span = Number(c.at(-1)!.start - first);
  const shown = c.filter((p) => p.rank <= threshold);
  let worst = 0;
  for (const p of c) {
    let nearest = Infinity;
    for (const anchor of shown)
      nearest = Math.min(nearest, Math.abs(Number(p.start - anchor.start)));
    worst = Math.max(worst, nearest);
  }
  return span ? +((100 * worst) / span).toFixed(2) : 0;
}
if (process.argv.includes("--gaps")) {
  console.log("scenario,meanWorstPctOff,meanWorstPctDefault,meanReplacements");
  for (const scenario of scenarios) {
    const runs = ["chain", "equal", "skewed"].includes(scenario) ? 1 : 20;
    let off = 0,
      on = 0,
      changed = 0;
    for (let seed = 1; seed <= runs; seed++) {
      const provider = createMemoryProvider(fixture(scenario, 1000, 1000, seed));
      const before = provider.prepareDisclosure({ version: "off", minimumPriorityGap: 0 });
      const after = provider.prepareDisclosure({ version: "default" });
      off += coverage(before, 10);
      on += coverage(after, 10);
      changed += before.candidates.filter(
        (c, i) => c.rank <= 10 && after.candidates[i]!.rank > 10,
      ).length;
    }
    console.log([scenario, ...[off, on, changed].map((x) => (x / runs).toFixed(2))].join(","));
  }
  process.exit(0);
}
const policies = [{ version: "progressive-2", order: progressive }, { version: "prominence-3" }];
console.log(process.version, cpus()[0]?.model);
console.log(
  "distribution,events,candidates,progressiveMs,prominenceMs,progressiveWorstPct,prominenceWorstPct,sharedTop10",
);
for (const size of [100, 1000, 2500, 5000]) {
  for (const scenario of size === 1000 ? scenarios : (["uniform"] as const)) {
    const provider = createMemoryProvider(fixture(scenario, size));
    const results = policies.map((p) => provider.prepareDisclosure(p));
    const timings = policies.map(() => [] as number[]);
    for (let run = 0; run < 7; run++) {
      for (const i of run % 2 ? [1, 0] : [0, 1]) {
        const start = performance.now();
        const stream = provider.prepareDisclosure(policies[i]!);
        timings[i]!.push(performance.now() - start);
        if (stream.candidateCount !== results[i]!.candidateCount)
          throw Error("Inconsistent snapshot");
      }
    }
    const shared = results[0]!.candidates.filter(
      (c, i) => c.rank <= 10 && results[1]!.candidates[i]!.rank <= 10,
    ).length;
    console.log(
      [
        scenario,
        size,
        results[0]!.candidateCount,
        ...timings.map((t) => t.sort((a, b) => a - b)[3]!.toFixed(3)),
        ...results.map((r) => coverage(r, 10)),
        shared,
      ].join(","),
    );
  }
}
