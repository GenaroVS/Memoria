import { parseArgs } from "node:util";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { cpus } from "node:os";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createMemoryProvider, validateDataset, type RankingWeights } from "@memoria/core";
import {
  applyScores,
  datasetFile,
  generate,
  json,
  distributions,
  type Config,
  type Distribution,
} from "./data.ts";
import { correctness, journey } from "./checks.ts";
import { ranking, grades } from "./ranking.ts";
import { benchmark, compare } from "./performance.ts";

const string = { type: "string" } as const;
const generator = {
  events: string,
  distribution: string,
  categories: string,
  durations: string,
  uncertainty: string,
  scored: string,
  start: string,
  end: string,
};
function number(
  value: string | undefined,
  fallback: number,
  min = 1,
  max = Number.MAX_SAFE_INTEGER,
  fraction = false,
) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (
    !value.trim() ||
    !Number.isFinite(n) ||
    n < min ||
    n > max ||
    (!fraction && !Number.isSafeInteger(n))
  )
    throw Error("Expected number between " + min + " and " + max);
  return n;
}
function weights(value: string): RankingWeights {
  const w = JSON.parse(value);
  if (
    !w ||
    typeof w !== "object" ||
    Array.isArray(w) ||
    Object.entries(w).some(
      ([key, v]) =>
        !["importance", "relevance", "influence", "statistical"].includes(key) ||
        typeof v !== "number" ||
        !Number.isFinite(v) ||
        v < 0,
    )
  )
    throw Error("Invalid ranking weights");
  return w;
}
async function run() {
  const mode = process.argv[2];
  const { values: v } = parseArgs({
    args: process.argv.slice(3).filter((a) => a !== "--"),
    options: {
      ...generator,
      seed: string,
      dataset: string,
      scores: string,
      labels: string,
      weights: string,
      k: string,
      runs: string,
      samples: string,
      out: string,
      baseline: string,
      threshold: string,
    },
  });
  const enabled = (name: string) => mode === "all" || mode === name;
  if (!["all", "performance", "e2e", "correctness", "ranking"].includes(mode ?? ""))
    throw Error("Unknown suite");
  if ((v.baseline && !enabled("performance")) || (v.threshold && !v.baseline))
    throw Error("Use --threshold with --baseline in a performance run");
  const generated = Object.keys(generator).some((key) => key in v);
  if (v.dataset && generated) throw Error("Choose a dataset or generator options");
  const synthetic = generated || (!v.dataset && v.seed !== undefined);
  const demo = !synthetic && !v.dataset;
  const config: Config = {
    events: number(v.events, 1000),
    distribution: (v.distribution ?? "uniform") as Distribution,
    seed: number(v.seed, 42, 0, 2147483647),
    categories: number(v.categories, 8),
    durations: number(v.durations, 0.2, 0, 1, true),
    uncertainty: number(v.uncertainty, 0.1, 0, 1, true),
    scored: number(v.scored, 0.8, 0, 1, true),
    start: v.start ?? "1990",
    end: v.end ?? "2030",
  };
  if (!distributions.includes(config.distribution))
    throw Error("Choose " + distributions.join(", "));
  const fixture = "apps/verification/fixtures/apollo";
  let data = synthetic ? generate(config) : datasetFile(v.dataset ?? fixture + ".json");
  if (v.scores || demo) data = applyScores(data, v.scores ?? fixture + ".scores.json");
  const hash = createHash("sha256");
  const { events: input, ...header } = data;
  hash.update(JSON.stringify(header));
  for (const e of input) hash.update(JSON.stringify(e) + "\n");
  const samples = number(v.samples, 30);
  const workload = {
    schema: 1,
    sha256: hash.digest("hex"),
    events: input.length,
    samples,
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpu: cpus()[0]?.model,
  };
  console.log(
    mode,
    synthetic ? config.distribution : demo ? "Apollo" : "local",
    input.length,
    "events",
  );
  global.gc?.();
  const before = process.memoryUsage().heapUsed;
  const t = performance.now();
  const p = createMemoryProvider(data);
  const initMs = performance.now() - t;
  global.gc?.();
  const retainedHeapBytes = global.gc ? process.memoryUsage().heapUsed - before : null;
  const malformed = config.distribution === "malformed";
  if (p.issues.length && (!malformed || p.issues.some((i) => i.code !== "invalid-time")))
    throw Error(
      "Input validation failed: " +
        JSON.stringify(p.issues.slice(0, 5).map(({ code, path }) => ({ code, path }))),
    );
  if (malformed && p.issues.length !== Math.floor(input.length / 10))
    throw Error("Unexpected rejection count");
  const events = malformed ? validateDataset(data).dataset!.events : input;
  const perf = enabled("performance")
    ? {
        initMs,
        retainedHeapBytes,
        ...(await benchmark(p, events, samples)),
        peakRssKiB: process.resourceUsage().maxRSS,
      }
    : undefined;
  if (perf) {
    const { latencyMs, ...summary } = perf;
    console.log(summary);
    console.table(latencyMs);
  }
  const threshold = number(v.threshold, 25, 0, Infinity, true);
  const comparison = v.baseline
    ? compare(
        { workload, performance: perf },
        json(v.baseline) as Parameters<typeof compare>[1],
        threshold,
      )
    : undefined;
  if (comparison) {
    console.table(comparison);
    if (comparison.some((c) => c.regression)) process.exitCode = 1;
  }
  const checks = enabled("correctness")
    ? await correctness(p, events, config, number(v.runs, 100))
    : undefined;
  if (checks) console.log("Correctness passed", checks);
  const e2e = enabled("e2e") ? await journey(p, events) : undefined;
  if (e2e) console.log("Journey passed", e2e);
  const quality = enabled("ranking")
    ? await ranking(
        p,
        events,
        number(v.k, 5, 1, 1e6),
        v.labels || demo ? grades(json(v.labels ?? fixture + ".labels.json"), events) : undefined,
        v.weights ? weights(v.weights) : undefined,
      )
    : undefined;
  if (quality) {
    console.log("Ranking at", quality.k, "with", quality.scored, "scored");
    console.table(quality.results);
  }
  let revision;
  try {
    revision = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    revision = null;
  }
  const date = new Date().toISOString();
  const report = {
    date,
    revision,
    mode,
    workload,
    generator: synthetic ? config : undefined,
    rejected: p.issues.length,
    performance: perf,
    comparison,
    threshold: comparison ? threshold : undefined,
    correctness: checks,
    e2e,
    ranking: quality,
  };
  const out = v.out ?? "verification-reports/" + date.replaceAll(":", "-") + "-" + mode + ".json";
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  console.log("Saved", out);
}
run().catch((error) => {
  console.error(error.message, error.cause?.message ?? "");
  process.exitCode = 1;
});
