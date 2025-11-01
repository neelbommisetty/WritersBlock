# WritersBlock Agent Guidelines

## Scope
- This repository is rebuilding the "story spark generation" experience from scratch.
- Use a Node.js 22 + TypeScript stack for all runtime code—avoid JavaScript-only modules.
- Preserve a clear separation between the unified story spark generator package, any future API surface, and user interfaces.

## Project layout conventions
- Place shared story spark logic in `packages/story-spark-generator/`.
- House low-level or shared core libraries under `libs/` (e.g., `libs/ai-core/`).
- Reserve `packages/` for user-facing modules (APIs, CLIs, UI packages).
- Any future HTTP API should import the story spark generator package rather than duplicating rendering logic.
- The front-end UI should live in `apps/web/` and consume the API.
- Store story spark seed data inside `packages/story-spark-generator/src/presets/` with one JSON file per catalog (e.g., `genres.json`, `plot-points.json`, `world-settings.json`).

## Data expectations
- Keep story spark components grouped by catalog in their respective JSON files with consistent keys.
- Avoid hardcoding strings inside code; consume them through the preset accessors exported by the story spark generator.
- Story spark seed entries should expose plain `name` and `description` strings without locale maps.
- Document any schema updates in the README with usage notes.

## Tooling & quality
- Use `pnpm` workspace scripts backed by Turborepo to orchestrate dependency builds and tests across the workspace.
- After installing dependencies, run a full `pnpm turbo run build` (or the aliased `pnpm build`) from the repository root so Turbo can prime caches and ensure every package has emitted its artefacts before working within a sub-package.
- Configure ESLint + Prettier with default TypeScript presets once tooling is added.
- Add Vitest or Jest coverage for the core story spark generator before expanding features.
- Record user-facing changes with a changeset entry in `.changeset/`.
- Ensure every commit that modifies a package or library includes an accompanying changeset scoped to the affected workspace (e.g. `@writers-block/story-spark-generator` or `libs/*`).
- **Include changesets in the same commit as the code changes**—do not create separate commits for changesets.
- When common utility behaviour already exists in a well-supported package (e.g. casing, pluralisation, randomisation), depend on that library instead of introducing bespoke helpers.
- Reference internal packages with `workspace:*` specifiers so pnpm always links the local sources, and surface any shared ambient
  types through the `/types` directory.
- When modifying Prisma schemas, generate migrations via the Prisma CLI (`prisma migrate ...`)—do **not** hand-edit files in `prisma/migrations/`; tracked migration SQL must always be tool-generated.

## Analytics
- Treat PostHog instrumentation as non-optional. Every feature should emit success and failure events that include `route`, `method`, `durationMs`, and relevant identifiers.
- Reuse `capturePromptEvent` on the API and the PostHog provider helpers on the web app; avoid wiring analytics directly to third-party clients in feature code.
- When introducing reusable UI primitives, expose props that let callers forward metadata into existing tracking events rather than creating ad-hoc analytics logic.
- Document any newly introduced event families or naming conventions so downstream dashboards stay coherent.

## API & UI expectations
- The API should provide endpoints for both deterministic and randomized prompt creation.
- The UI must support selecting genre, plot point, and setting, with fallbacks to random values.
- Plan for future personalization factors (user history, difficulty, etc.) when designing data contracts.
- Adopt the shadcn/ui component library across `apps/web/`. Replace custom elements inside `apps/web/components/ui/` with the shadcn equivalents instead of maintaining bespoke implementations, and ensure the shadcn theming configuration aligns with the existing design tokens/theme.

## Documentation
- Update `README.md` whenever you introduce new scripts, directories, or workflows.
- Include setup steps for both API and UI when they are created.
