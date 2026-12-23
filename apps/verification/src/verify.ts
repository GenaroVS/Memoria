import { spawnSync } from "node:child_process";
import { distributions } from "./data.ts";

const suites = {
  all: ["Run performance, correctness, e2e and ranking", "--dataset verification-data/events.json"],
  correctness: [
    "Compare queries with a linear scan and run property tests",
    "--events 2000 --seed 17 --runs 500",
  ],
  e2e: ["Exercise provider navigation without a browser", "--distribution overlap --events 10000"],
  performance: ["Measure latency, throughput and memory", "--events 10000 --samples 100"],
  ranking: [
    "Evaluate the top K events under different weights",
    `--k 5 --weights '{"importance":3}'`,
  ],
  matrix: ["Benchmark 100, 1k, 10k, 100k and 1M events in separate processes", "--samples 3"],
};

function command(mode: string) {
  return mode === "all" ? "pnpm verify" : "pnpm verify:" + mode;
}

function help(mode: keyof typeof suites) {
  const [description, example] = suites[mode];
  const matrix = mode === "matrix";
  const enabled = (suite: string) => mode === "all" || mode === suite;
  const lines = [`Usage: ${command(mode)} [options]`, description];
  if (mode === "all") {
    lines.push("", "Individual commands (matrix is opt-in):");
    for (const [name, [summary]] of Object.entries(suites)) {
      if (name !== "all") lines.push("  " + command(name).padEnd(26) + summary);
    }
  }
  if (matrix) {
    lines.push("", "Allow several GiB of free memory. Each process has a 6 GiB heap limit.");
  } else {
    lines.push(
      "",
      "Input (defaults to the Apollo demo with scores and labels):",
      "  --dataset FILE      Local JSON instead of generated data",
      "  --scores FILE       Replace scores with a JSON array",
      "  --out FILE          New JSON report (default: timestamped in verification-reports/)",
      "  --events N          Generate N events (default 1000)",
    );
  }
  lines.push(
    "",
    matrix
      ? "Generated data:"
      : "Generator options (select synthetic data unless using only --seed with --dataset):",
    "  --seed N            Reproducible generation and property cases (42)",
    "  --categories N      Category count (8)",
    "  --start DATE        ISO date or UTC timestamp (1990)",
    "  --end DATE          ISO date or UTC timestamp (2030)",
    "  --durations F       Fraction with durations (0.2)",
    "  --uncertainty F     Fraction of points with uncertainty (0.1)",
    "  --scored F          Fraction with scores (0.8)",
    "  --distribution NAME Default uniform. Choices:",
    "                      " + distributions.join(", "),
  );
  if (mode !== "e2e") lines.push("", "Suite options:");
  if (enabled("correctness")) lines.push("  --runs N            Property test cases (100)");
  if (matrix || enabled("performance"))
    lines.push("  --samples N         Samples per benchmark (30)");
  if (enabled("performance"))
    lines.push(
      "  --baseline FILE     Compare with a matching performance report",
      "  --threshold PCT     Fail above this p95 increase (25, requires --baseline)",
    );
  if (enabled("ranking"))
    lines.push(
      "  --k N               Number of ranked events (5)",
      "  --labels FILE       JSON mapping every event ID to a grade from 0 to 5",
      "  --weights JSON      Set importance, relevance, influence or statistical weights",
    );
  lines.push(
    "  -h, --help          Show help without building or running checks",
    "",
    "Example: " + command(mode) + " " + example,
    "Guide: apps/verification/README.md",
  );
  return lines.join("\n");
}

const mode = process.argv[2] as keyof typeof suites;
if (!Object.hasOwn(suites, mode)) throw Error("Unknown suite");
if (process.argv.slice(3).some((arg) => arg === "--help" || arg === "-h")) {
  console.log(help(mode));
} else {
  const build = spawnSync("pnpm", ["--filter", "@memoria/core", "build"], { stdio: "inherit" });
  if (build.error) throw build.error;
  if (build.status !== 0) process.exit(build.status ?? 1);
  if (mode === "matrix") await import("./matrix.ts");
  else await import("./cli.ts");
}
