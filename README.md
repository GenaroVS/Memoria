# Memoria

A TypeScript workspace for an interactive timeline component. Core implements dataset validation, temporal queries and an indexed in-memory provider. The React renderer displays a responsive timeline, proportional overview and paginated event list. See [the contract guide](docs/contracts.md) for usage and validation rules.

For timeline interactions, see the [progressive disclosure specification](docs/specs/timeline-disclosure.md), [glossary](GLOSSARY.md) and [architecture decision](docs/adr/0001-timeline-disclosure.md).

For the continuous timeline, see the [migration plan](docs/specs/continuous-timeline.md) and [semantic disclosure specification](docs/specs/semantic-disclosure.md). The playground uses [prepared event eligibility](docs/contracts.md#semantic-disclosure) to keep membership stable while scrolling.

| Directory | Responsibility |
| --- | --- |
| `packages/core` | Event types, time calculations, navigation, layout and providers |
| `packages/scoring` | Optional scoring and classification |
| `packages/renderer` | Presentation and interactions, starting with `@memoria/renderer/react` |
| `apps/playground` | React development host and browser smoke tests |
| `apps/verification` | [Headless checks, benchmarks and ranking evaluation](apps/verification/README.md) |

## Development

Use Node.js 24 and pnpm 11.25.0. From the repository root, run

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm dev
```

The playground demonstrates responsive placement, custom cards, a draggable overview and 30 simultaneous observations. Append `?remote` to simulate delayed results or `?hidden` to start with the timeline hidden. Library builds use Vite Library Mode and emit TypeScript declarations into each package's `dist/` directory.

### Continuous scrolling prototype

Open `/?continuous` in the playground. Drag across the proportional overview to preview both years, or enter two years and choose **Fit years**. Scroll past either boundary, inspect the 1954 group and select a reading. Fitting 1963–1977 shows individual entries on either side of the selection as you scroll.

Use **+** and **−** to zoom around the center, or double-click the timeline background to zoom around a particular date. The focused timeline accepts the same keys. At high zoom, consecutive readings stay within 168 pixels of each other. Break labels show the elapsed time. **Full history** resets the scale. After scrolling settles, copy the URL to reopen the same center date and zoom. The [camera contract](docs/contracts.md#continuous-camera) describes how this works.

This [prototype](docs/specs/continuous-timeline.md) uses a complete fictional station log with one 64-year hiatus. It ranks 24 candidates once using local prominence. The zoom presets are 2, 4, 8, 16 and 24. Brushing can stop between presets. Only cards within one screen of the viewport are mounted. It uses native vertical scrolling and fixed card dimensions. The regular viewer still handles custom cards, remote providers, uncertain dates and durations. See [ADR 0002](docs/adr/0002-continuous-navigation.md).

### Compare disclosure algorithms

Open `/?compare` to try **Progressive** and **Prominence** on identical data. Scroll a column to follow its date across the row. Use **+** and **−** to jump between rank cutoffs, or unlink the columns. A brush evaluates each method independently at the same focal date. The rank cutoff stays fixed while scrolling. Click any card to compare the ranks of its members.

**Priority gap** controls how far ahead a neighbor must be to suppress a candidate in Prominence. Start at 0.05 weighted priority points or select 0 to restore the original rule. Compare Chain and Shuffled for the same scores in different chronological orders. Changing the gap keeps the date and rank cutoff in each column.

Try **Chain**, **Equal** and **Skewed** with 1,000 events to stress the effect of priority. These three controlled fixtures have regular starts and ignore the seed. The ten [verification distributions](apps/verification/src/generate.ts) share the same generator as the CLI. Deep time and the fixed dates in Mixed retain their fixture dates regardless of the period selector.

Both columns use the same compressed spacing. The overview is proportional to time. One exact-start group counts as a single candidate, while the shown total counts each underlying record. The comparison caps rows at 2,500 records because progressive selection does quadratic work. Run `pnpm verify:disclosure` after building core to repeat the [benchmark and coverage evaluation](docs/disclosure-benchmark.md).

## Checks

```sh
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

Use `pnpm format` to apply formatting. For an existing Chromium installation, set `CHROMIUM_PATH` to the executable path and skip the browser installation step.

Run `pnpm verify --help` to list verification commands. Append `-h` or `--help` to any suite, such as `pnpm verify:ranking -h`, for options and an example.

Run `pnpm verify` for the Apollo example or `pnpm verify --dataset verification-data/events.json` for a local dataset. See the [verification guide](apps/verification/README.md) for input formats and performance comparisons.
