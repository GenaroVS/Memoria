# Repository Guidelines

Memoria discovers historical records, merges their evidence into event drafts, and publishes reviewed timelines. The workspace is at the planning stage. The layout and commands below describe the intended TypeScript workspace.

## Project Structure

- `apps/workbench/` houses the local curator UI and Node server for collection, review, and export.
- `apps/viewer/` houses the static public viewer. Keep viewer-only assets with the app.
- `packages/` houses reusable connectors, event and publication schemas, and timeline rendering primitives. Keep time and layout calculations independent of React.
- Colocate unit tests and small fixtures with their modules. Put import-to-publish scenarios under `tests/`.

## Build, Test, and Development

Once the workspace is scaffolded, expose these scripts from the root package manifest.

- `npm run dev` starts the local workbench and viewer.
- `npm run build` checks types and builds production artifacts.
- `npm test` runs the test suite with local fixtures.

## Coding Style

Use TypeScript with two-space indentation. Use `PascalCase` for React components and exported types, `camelCase` for functions and variables, and `kebab-case` for other filenames. Validate connector responses and published data at their boundaries. Keep source timestamps separate from event occurrence dates. Published events require curator approval and a public citation. Store credentials, private source text, and raw captures outside the public build.

## Testing

Use `*.test.ts` or `*.test.tsx` for colocated tests. Cover connector retries and overlapping runs, duplicate and conflicting evidence, parent timeline visibility, and export privacy when changing those behaviors. Use fixtures for routine tests so contributors can run them without API credentials.

## Commits and Pull Requests

Use concise, imperative commit subjects, for example `Add resumable arXiv backfill`. In pull requests, summarize the user-visible change and list the checks you ran. Link related issues when available and include screenshots or a short recording for viewer or workbench UI changes.

## Agent skills

The Matt Pocock Skills plugin supplies the core engineering skills. This repo adds complementary skills from [mattpocock/skills](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills/engineering) under `.agents/skills/`. Keep the existing design prototype skill when updating.

### Issue tracker

Track public work in [Memoria GitHub Issues](https://github.com/GenaroVS/Memoria/issues). See [issue tracker conventions](docs/agents/issue-tracker.md).

### Triage labels

Use the five default [triage labels](docs/agents/triage-labels.md) for issues.

### Domain docs

Memoria uses a single glossary and a shared directory for architecture decisions. See [domain docs](docs/agents/domain.md).
