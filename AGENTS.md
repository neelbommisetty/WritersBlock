# WritersBlock Agent Guidelines

## Scope
- This repository is rebuilding the "prompt generation" experience from scratch.
- Prioritize a Node.js + TypeScript stack for all runtime code.
- Preserve a clear separation between the core prompt generator, the API surface, and any user interface.

## Project layout conventions
- Place shared prompt logic in `packages/prompt-core/`.
- The HTTP API should live in `apps/api/` and expose REST endpoints that wrap the core generator.
- The front-end UI should live in `apps/web/` and consume the API.
- Store prompt seed data under `data/presets/` with one JSON file per catalog (e.g., `genres.json`, `plot-points.json`, `world-settings.json`).

## Data expectations
- Keep prompt components grouped by catalog in their respective JSON files with consistent keys.
- Avoid hardcoding strings inside code; fetch them from the prompt seed files instead.
- Prompt seed entries should expose plain `name` and `description` strings without locale maps.
- Document any schema updates in the README with usage notes.

## Tooling & quality
- Use `npm` scripts to orchestrate builds and tests.
- Configure ESLint + Prettier with default TypeScript presets once tooling is added.
- Add Vitest or Jest coverage for the core prompt generator before expanding features.

## API & UI expectations
- The API should provide endpoints for both deterministic and randomized prompt creation.
- The UI must support selecting genre, plot point, and setting, with fallbacks to random values.
- Plan for future personalization factors (user history, difficulty, etc.) when designing data contracts.

## Documentation
- Update `README.md` whenever you introduce new scripts, directories, or workflows.
- Include setup steps for both API and UI when they are created.
