# Memoria

A TypeScript workspace for an interactive timeline component. Core implements dataset validation, temporal queries and an indexed in-memory provider. The React renderer displays a responsive timeline, proportional overview and paginated event list. See [the contract guide](docs/contracts.md) for usage and validation rules.

For the proposed timeline interactions, see the [progressive disclosure specification](docs/specs/timeline-disclosure.md), [glossary](GLOSSARY.md) and [architecture decision](docs/adr/0001-timeline-disclosure.md).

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
