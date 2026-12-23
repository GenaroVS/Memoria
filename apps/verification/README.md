# Headless verification

Run from the repository root with Node 24 and pnpm 11.25. Each verification run builds core and exercises its public package entry point. No browser or external service is needed.

```sh
pnpm install --frozen-lockfile
pnpm verify
pnpm verify:correctness --distribution mixed --events 2000 --seed 17 --runs 500
pnpm verify:e2e --distribution overlap --events 10000
pnpm verify:performance --distribution bursty --events 10000 --samples 100
pnpm verify:ranking --k 5 --weights '{"importance":3,"relevance":0.5}'
```

Use `pnpm verify --help` for the command list or append `-h` or `--help` to any command above or `pnpm verify:matrix`. Help skips the build and writes no reports.

## Design

```text
Apollo / local JSON / seeded generator
             │
       optional scores
             ├── independent calendar + linear scan ── expected matches
             │                                              │
             └── createMemoryProvider ── public queries ── checks
                          │                                 │
                   timing + memory                  journeys + ranking
                          └────────── terminal + JSON ──────┘
```

- **Correctness** compares ordered pages and bucket counts with a linear scan. An independent Gregorian calculation maps years into a native UTC 400-year cycle. Checks cover overlapping durations, half-open ranges, filters, ties, viewport budgets, clustered totals and reweighting. Each run also uses fast-check to generate and shrink cases. Repeat the command with the same seed and run count to reproduce a failure.
- **E2E** drives the provider through overview, wide view, brush, zoom, pan, filtering, detail, rapid window changes, cache eviction, reset, cancellation, bad queries, cursor reuse and full traversal. Step timings include verification work. These are provider calls representing navigation. UI events and controller state remain outside this suite.
- **Performance** runs before the other checks. Each operation reports nearest-rank latency percentiles in milliseconds and sequential operations per second. The scan uses 1,000-row pages.
- **Ranking** evaluates the individual events surfaced by the viewport against optional grades.

## Bring your own data

Save the following as `verification-data/events.json`. Both this root directory and `verification-reports/` are ignored by Git. Use authorized local data. The harness loads the complete JSON file in memory.

```json
[
  {
    "id": "a",
    "title": "Apollo 11 mission",
    "time": { "start": "1969-07-16", "end": "1969-07-24" },
    "categories": ["Flight"]
  },
  {
    "id": "b",
    "title": "Moon landing",
    "time": { "start": "1969-07-20T20:17:40Z" },
    "categories": ["Landing"]
  }
]
```

```sh
pnpm verify --dataset verification-data/events.json
```

Arrays use dataset ID `local` and version `1`. A full [EventDataset](../../docs/contracts.md) can specify its own ID, version, context and bounds. Start alone represents a point. Calendar end dates include their written unit. Timestamp ends are exclusive. Invalid rows or incompatible scores fail the run so dropped data cannot skew the results.

The included [Apollo fixture](fixtures/apollo.json) records the launch dates of Apollo 7–17. See [NASA's Apollo Flight Journal](https://www.nasa.gov/history/afj/) for mission histories. The categories, grades and scores are illustrative editorial choices for this exercise. Use this command to try every file input.

```sh
pnpm verify --dataset apps/verification/fixtures/apollo.json \
  --scores apps/verification/fixtures/apollo.scores.json \
  --labels apps/verification/fixtures/apollo.labels.json
```

- `--scores` replaces embedded scores with an array of [EventScores](../../packages/core/src/scores.ts), including provenance matching the dataset and version. Unmatched events become unscored. Duplicate and unknown score IDs fail. Use this for precomputed Jev output. No model runs during verification.
- `--labels` takes a JSON object mapping every event ID to an integer grade from 0 through 5. Grade independently of the supplied scores. Grades 4 and 5 count as relevant. Without labels, precision, recall and NDCG are null.
- The default demo loads all three fixture files. Passing just the Apollo dataset runs it unscored and ungraded.

## Interpreting ranking

For each strategy, request a viewport with a budget of 2K, take individual events, sort them by weighted score with chronological tie breaks, and evaluate the first K (default 5). This measures promotion and scoring together. The provider itself returns chronological items. Compare zero weights, importance alone, default weights, and optional custom weights. Omitted weights default to one.

Precision divides relevant hits by K capped at the eligible population. Recall divides by all relevant events in bounds. NDCG uses exponential gain and logarithmic discount relative to the ideal graded ordering. Category coverage measures the fraction of available categories represented. Stability measures the Jaccard overlap of selected IDs after trimming the first of 16 overview buckets when possible. Undefined ratios are null. Small illustrative fixtures are useful for checking mechanics. Evaluate real scoring decisions with independently graded datasets.

## Repeatable workloads

Any generator option selects synthetic data. Defaults are 1,000 events, seed 42, eight categories and the years 1990 to 2030. Tune with `--events`, `--seed`, `--categories`, `--start`, `--end`, `--durations 0.2`, `--uncertainty 0.1` (among points) and `--scored 0.8`. Use ISO dates or UTC timestamps. A seed alongside a local file controls the generated property cases.

Choose `--distribution` from uniform, bursty, sparse, simultaneous, overlap, deep, unscored, dominant, mixed or malformed. Special distributions override relevant options, e.g. deep uses astronomical years and malformed expects every tenth row to be rejected.

```sh
pnpm verify:matrix --samples 3
```

This opt-in smoke test starts a fresh process at 100, 1k, 10k, 100k and 1M events with a 6 GiB heap ceiling per process. Allow several GiB of free memory. Use at least 100 samples for tail estimates. Three samples only establish that each size runs.

## Compare revisions

```sh
pnpm verify:performance --events 10000 --samples 100 --out verification-reports/base.json
# After a change, on the same idle machine
pnpm verify:performance --events 10000 --samples 100 --baseline verification-reports/base.json --threshold 25
```

Reports default to timestamped files. Named outputs must be new files. Reports include a dataset fingerprint, environment, HEAD revision, counts and metrics. They omit event payloads. A comparison requires matching input fingerprint, sample count, schema, Node version, CPU model, platform and architecture. A p95 increase over the threshold percentage (default 25) sets a failing exit code. Repeat noisy results, especially sub-millisecond calls. CI archives reports for review and gates correctness. Timing thresholds are opt-in.

Initialization covers validation and indexing after data loading. Retained heap is the approximate GC-adjusted increase during initialization. Peak RSS covers the whole process through benchmarking, including input generation. Overview cold queries rotate eight resolutions to evict cache entries. Very short spans may collapse resolutions, so their first query is labelled overviewFirst. Warm queries immediately repeat the request. When labels are available, overviewCategories combines categories from consecutive events and overviewIntersection requires both categories and tags from one event. These measurements use report schema 2. Range pages and narrow viewports rotate through overview buckets. Wide viewports use the full extent. Both viewport sizes request at most 40 items.
