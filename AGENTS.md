# Repository Guidelines

Memoria presents a single chronological event stream to readers and agents.

## Guiding principles for scoring and data access

1. Memoria owns the scoring method and supplies the TypeSafe Jev integration. Consumers control storage and execution. They can use Memoria scoring, supply compatible scores, or provide unscored events.
2. Validate supplied scores against a versioned contract. Check scale, event ID, dataset version, scoring context, and rubric. Record provenance. Compatibility alone cannot establish quality. Treat incompatible scores as unavailable and report why.
3. Separate dataset scoring from viewport ranking. Reuse prepared scores and statistics across pans, zooms, filters, and layout changes. Never call Jev during navigation. Recompute only results affected by changes to data, context, or scoring configuration.
4. Match preparation to where the data lives.
   - **Static client dataset.** Parse the entire dataset once per version. Build and reuse time and filter indexes, global statistics, and overview aggregates. Render only what fits.
   - **External provider.** Compute global statistics and persist scores near the data. Request bounded overview aggregates, visible summaries or clusters, and selected details. Never download the full history for interactive rendering or global analysis. Explicit authorized headless scans can page through the whole stream.
5. Keep rendering and navigation available without Jev. Use chronological order and density-based grouping when scores are missing.

## Project Structure

Keep the input contract, classification logic, and timeline rendering independently testable. Keep time and layout calculations independent of React. Use caller-supplied fixtures for development.

## Coding Style

Use TypeScript with two-space indentation, `PascalCase` for React components, `camelCase` for functions and variables, and `kebab-case` for other filenames.

## Testing

Run `pnpm verify --help` for headless verification commands and `pnpm verify:<suite> --help` for suite options.

Colocate unit tests and small fixtures with their modules. Cover payload validation, classification, local and remote query parity, score fallback, date precision, and intervals crossing the viewport. Verify keyboard navigation, narrow screens, and link restoration in the viewer.

## Commits and Pull Requests

Use concise, imperative commit subjects. In pull requests, summarize the user-visible change, list the checks run, and link related issues. Include screenshots or a short recording for viewer changes. Keep private requirements and research out of public commits and issues.

## Review Guidelines

Apply these criteria when reviewing GitHub issues and pull requests.

### Context and understanding

- Read the issue or PR description, discussion, relevant current code, callers, tests, and linked implementations.
- Distinguish proposed changes from existing behavior.
- Understand the intended behavior and affected responsibilities before evaluating the proposed solution.

### Correctness and testing

- Assess correctness, edge cases, and potential regressions.
- Identify missing tests and insufficient coverage.
- Verify interface contracts and compatibility with existing callers.

### Code design and architecture

- Evaluate abstractions, cohesion, dependencies, and separation of responsibilities.
- Consider whether responsibilities belong in a separate domain or module.
- Before recommending extraction, explain the proposed boundary, practical benefits, and tradeoffs.
- Avoid speculative refactoring and unnecessary abstractions.

### Simplicity and maintainability

- Identify unnecessary comments, verbosity, and duplication.
- Recommend concrete simplifications where they improve readability or maintainability.

### Review output

- Provide a concise verdict.
- Prioritize findings by severity and impact.
- Include file and line references where available.
- Explain the impact of each finding and provide concrete recommendations.
- Separate defects from optional simplifications.
- Explicitly identify verification gaps.
- State when no material issues were found.

## Agent skills

The Matt Pocock Skills plugin supplies the core engineering skills. This repo adds complementary skills from [mattpocock/skills](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills/engineering) under `.agents/skills/`. Keep the existing design prototype skill when updating.

### Issue tracker

Track public work in [Memoria GitHub Issues](https://github.com/GenaroVS/Memoria/issues). See [issue tracker conventions](docs/agents/issue-tracker.md).

### Triage labels

Use the five default [triage labels](docs/agents/triage-labels.md) for issues.

### Domain docs

Memoria uses a single glossary and a shared directory for architecture decisions. See [domain docs](docs/agents/domain.md).
