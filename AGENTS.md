# Repository Guidelines

Memoria is a planned timeline UI component. Its input API accepts display-ready events from a caller. TypeSafe Jev classifies their relevance and importance. The timeline renders the classified events.

## Project Structure

Keep the input contract, classification logic, and timeline rendering independently testable. Keep time and layout calculations independent of React. Use caller-supplied fixtures for development.

## Coding Style

Use TypeScript with two-space indentation, `PascalCase` for React components, `camelCase` for functions and variables, and `kebab-case` for other filenames.

## Testing

Colocate unit tests and small fixtures with their modules. Cover payload validation, classification, parent and child visibility, date precision, and intervals crossing the viewport. Verify keyboard navigation, narrow screens, and link restoration in the viewer.

## Commits and Pull Requests

Use concise, imperative commit subjects. In pull requests, summarize the user-visible change, list the checks run, and link related issues. Include screenshots or a short recording for viewer changes. Keep private requirements and research out of public commits and issues.

## Agent skills

The Matt Pocock Skills plugin supplies the core engineering skills. This repo adds complementary skills from [mattpocock/skills](https://github.com/mattpocock/skills/tree/61703f8f71d668e40369940cc95e0d758d02e67b/skills/engineering) under `.agents/skills/`. Keep the existing design prototype skill when updating.

### Issue tracker

Track public work in [Memoria GitHub Issues](https://github.com/GenaroVS/Memoria/issues). See [issue tracker conventions](docs/agents/issue-tracker.md).

### Triage labels

Use the five default [triage labels](docs/agents/triage-labels.md) for issues.

### Domain docs

Memoria uses a single glossary and a shared directory for architecture decisions. See [domain docs](docs/agents/domain.md).
