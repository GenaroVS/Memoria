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

This [prototype](docs/specs/continuous-timeline.md) uses a complete fictional station log with one 64-year hiatus. It prepares eight semantic levels once and mounts cards within one screen of the viewport. Try stepping back from the 1880–1882 cluster to full history, then opening a cluster to browse its members. It uses native vertical scrolling and fixed card dimensions. The regular viewer still handles custom cards, remote providers, uncertain dates and durations. See [ADR 0002](docs/adr/0002-continuous-navigation.md).

### Compare disclosure algorithms

Open `/?compare`. Each row uses one seeded dataset from the [verification generator](apps/verification/src/generate.ts). Scroll a column to follow the same date across its row, use **+** and **−** to step each algorithm one level within its own limits, or unlink the controls. Click the overview to jump and drag to choose a level around an interval. If the interval exceeds the broadest level, the view centers on its midpoint. Click any card to compare that event’s first appearance across methods.

| Method | How it selects candidates |
| --- | --- |
| Original | Uses the same eight separations as `/?continuous`, including steps that reveal no new events. |
| Content-driven | Tries progressively shorter separations at three quarters of the previous distance until reaching the target. Keeps the closest sampled count that adds candidates. |
| Progressive | Starts with the highest priority. Then maximizes `(1 + priority) × log(1 + nearest disclosed distance / median positive gap)`. |
| Prominence | Orders candidates by distance to the nearest higher-priority neighbor on either side. Equal scores use a deterministic dispersed ordering. |

The three experiments start with a target of ten candidates and double the count at each step. An exact-start group counts as one candidate. The displayed event total includes its members. All methods use the same compressed card spacing rule. Only the overview is proportional to time. Deep time and the fixed dates in Mixed retain their fixture dates regardless of the period selector.

Try **Sparse** with 1,000 events and a 40-year period to see the fixed schedule jump into detail. Use **Unscored** to compare tie handling. The interactive experiment caps the size at 2,500 events per dataset because the progressive reference implementation does quadratic work during preparation.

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
