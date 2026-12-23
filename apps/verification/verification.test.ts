import { navigateApollo } from "./src/navigation.ts";
import { expect, it } from "vitest";
import { createMemoryProvider } from "@memoria/core";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyScores, datasetFile, distributions, generate, json } from "./src/data.ts";
import { reference } from "./src/reference.ts";
import { correctness, journey, walk } from "./src/checks.ts";
import { grades, metrics, ranking } from "./src/ranking.ts";
import { compare, stats } from "./src/performance.ts";
const config = {
  events: 40,
  seed: 42,
  categories: 3,
  durations: 0.3,
  uncertainty: 0.2,
  scored: 0.6,
  start: "1980",
  end: "2030",
  distribution: "mixed",
} as const;
const fixture = fileURLToPath(new URL("./fixtures/apollo", import.meta.url));
const apollo = datasetFile(fixture + ".json");

it.each(distributions)("replays %s and checks valid rows", async (distribution) => {
  const data = generate({ ...config, distribution });
  expect(generate({ ...config, distribution })).toEqual(data);
  const provider = createMemoryProvider(data);
  expect(provider.issues.length).toBe(distribution === "malformed" ? 4 : 0);
  const events = data.events.filter((_, i) => distribution !== "malformed" || i % 10 !== 9);
  await walk(provider, {}, 3, reference(events)());
  await journey(provider, events);
});
it("checks seeded windows and reports a provider dropping a page", async () => {
  const p = createMemoryProvider(apollo);
  await correctness(p, apollo.events, config, 30);
  await expect(
    walk(
      { ...p, getPage: async () => ({ ok: true, value: { events: [] } }) },
      {},
      5,
      apollo.events,
    ),
  ).rejects.toThrow();
});
it("handles astronomical years, coarse periods and offsets independently", () => {
  const scan = reference([
    {
      id: "coarse",
      title: "era",
      time: { start: { value: "-1000000000", precision: "billion-years" } },
    },
    { id: "offset", title: "midnight", time: { start: "0000-01-01T01:00+01:00" } },
  ]);
  expect(scan({ range: { start: "-000001", end: "0000" } }).map((e) => e.id)).toEqual(["coarse"]);
  expect(scan({ range: { start: "0000", end: "0001" } }).map((e) => e.id)).toEqual(["offset"]);
});
it("separates graded evaluation from unlabelled coverage", async () => {
  const scored = applyScores(apollo, fixture + ".scores.json");
  const labels = grades(json(fixture + ".labels.json"), apollo.events);
  const p = createMemoryProvider(scored);
  expect((await ranking(p, scored.events, 5, labels)).results[1]?.precision).toBe(0.8);
  expect((await ranking(p, scored.events, 5)).results[0]?.precision).toBeNull();
  expect(metrics([5, 4], [4, 1, 5], 2)).toEqual({ precision: 1, recall: 1, ndcg: 1 });
  expect(() => grades({}, apollo.events)).toThrow();
  expect(() => grades({ a: 6 }, apollo.events)).toThrow();
});
it("compares matching p95 values only", () => {
  const report = (n: number, workload = "a") => ({
    workload,
    performance: { latencyMs: { range: stats([1, 2, n]) } },
  });
  expect(compare(report(125), report(100), 25)[0]?.regression).toBe(false);
  expect(compare(report(126), report(100), 25)[0]?.regression).toBe(true);
  expect(() => compare(report(100, "b"), report(100), 25)).toThrow();
});
it("loads local arrays, saves a content-free report and rejects bad dates", () => {
  const dir = mkdtempSync(join(tmpdir(), "memoria-"));
  const input = join(dir, "input.json"),
    out = join(dir, "report.json");
  const execute = () =>
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL("./src/cli.ts", import.meta.url)),
        "all",
        "--dataset",
        input,
        "--runs",
        "3",
        "--samples",
        "2",
        "--out",
        out,
      ],
      { stdio: "pipe" },
    );
  try {
    writeFileSync(input, JSON.stringify(apollo.events));
    execute();
    expect(readFileSync(out, "utf8")).not.toContain("Apollo");
    expect(JSON.parse(readFileSync(out, "utf8")).e2e.count).toBe(11);
    writeFileSync(
      input,
      JSON.stringify([{ id: "1", title: "Bad", time: { start: "2020-02-31" } }]),
    );
    expect(execute).toThrow(/invalid|calendar|empty snapshot/i);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
it("navigates Apollo 11 through the core controller", navigateApollo);
