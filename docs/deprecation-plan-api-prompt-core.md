# Deprecation Plan: `@writers-block/api` and `@writers-block/prompt-core`

## Objectives
- Retire the legacy API and prompt-core packages while keeping the repository buildable at every step.
- Consolidate prompt preset data and runtime logic into `@writers-block/story-prompt-generator`.
- Expose preset catalogs through the story prompt generator so every workspace package shares a single dependency.

## Current State Snapshot
- `@writers-block/api` depends on `@writers-block/prompt-core` for prompt assembly but has no active consumers.
- `@writers-block/prompt-core` holds the rendering engine and expects preset catalogs from `data/presets`, and it also has no consumers.
- `@writers-block/story-prompt-generator` already provides `generatePrompt` helpers but does not ship preset data today.
- Preset JSON files (`genres`, `plot-points`, `world-settings`) live in the root `data/presets` directory.

## Guiding Principles
1. Keep the monorepo green (build, lint, test, typecheck) after every change.
2. Sequence code changes so dependencies flow from `story-prompt-generator` only after it owns presets and core logic.
3. Remove unused packages and configuration as soon as the replacement code is available.
4. Maintain Turborepo pipeline integrity (build, lint, test, typecheck) at each milestone.

## Phase 1 – Prepare Story Prompt Generator (Week 1)
1. **Design Unified Generator API**
   - Specify how `@writers-block/story-prompt-generator` will expose presets (e.g., `getPresets()` or individual catalogs).
   - Decide on TypeScript types for preset entries and ensure parity with existing prompt assembly logic.
2. **Plan Data Migration**
   - Map current JSON catalog structure to new locations under `packages/story-prompt-generator` (e.g., `src/presets/`).
   - Define validation and build steps so bundlers include preset JSON (consider using `assert { type: 'json' }`).
3. **Update Tooling Plan**
   - Document required changes to build scripts, lint configs, and tests before moving data.
   - Outline changesets that will accompany each package update.

## Phase 2 – Implement Story Prompt Generator Enhancements (Weeks 2–3)
1. **Move Preset Data**
   - Relocate `data/presets/*.json` into `packages/story-prompt-generator/src/presets/`.
   - Update build tooling to copy or import JSON into the package bundle.
   - Add automated validation (e.g., Zod schemas) to guarantee data integrity during builds.
2. **Expose Preset Accessors**
   - Extend `story-prompt-generator` exports with functions like `listGenres`, `listPlotPoints`, and `listWorldSettings`, or a unified `getPresets` API.
   - Provide TypeScript typings and documentation for these accessors.
   - Add Vitest coverage to ensure exports surface all expected fields.
3. **Ship Changes**
   - Update the package README with usage examples demonstrating prompt generation and preset retrieval.
   - Publish a changeset noting the new preset access APIs and data relocation.

## Phase 3 – Fold Prompt Core into Story Prompt Generator (Week 4)
1. **Inline Prompt-Core Logic**
   - Copy rendering utilities and prompt assembly logic from `packages/prompt-core` into `story-prompt-generator`.
   - Align file structure and exports so no other workspace package depends on `prompt-core`.
2. **Update Dependencies**
   - Remove `prompt-core` references from `package.json` files and replace them with `story-prompt-generator` imports.
   - Ensure all build, lint, and test scripts succeed after dependency swaps.
3. **Remove Package**
   - Delete `packages/prompt-core` sources, configs, and scripts from Turborepo once the generator owns the logic.
   - Publish a final patch release marking the npm package as deprecated, then remove it from the workspace.

## Phase 4 – Retire API Package (Week 5)
1. **Inline Required API Logic**
   - Move any reusable HTTP handlers or serializers into a shared library if they remain valuable.
   - Delete unused routes and middleware inside `packages/api`.
2. **Remove Package References**
   - Update Turborepo configs, workspace settings, and CI scripts to exclude the API package.
   - Remove `packages/api` from the repo after confirming no builds or tests reference it.
3. **Publish Deprecation Release**
   - Publish a final patch version marking `@writers-block/api` as deprecated on npm.
   - Archive the package directory in version control history.

## Phase 5 – Repository Cleanup (Week 6)
1. **Remove Legacy Data Folder**
   - Delete the root `data/presets` directory after verifying all data has moved into `story-prompt-generator`.
   - Update import paths throughout the repo to use the new preset location.
2. **Update Documentation**
   - Refresh READMEs and architectural docs to reflect the simplified package layout.
   - Document the new preset access API in `story-prompt-generator`.
3. **Final Tooling Pass**
   - Prune unused npm scripts, pipeline tasks, and configuration that referenced the removed packages.
   - Add or update changesets summarizing the removals and new generator capabilities.

## Risk Mitigation
- Maintain a rollback branch with the original package structure until migrations are validated.
- Ensure type-compatible exports during the consolidation so unit tests continue to pass.
- Use feature flags or environment toggles when rolling out changes to any environments that still rely on the API artifacts.
- Keep release tags for each milestone so reverting to a known good state is straightforward.

## Success Criteria
- The monorepo builds and tests succeed without `@writers-block/api` or `@writers-block/prompt-core`.
- All prompt logic and preset data live inside `@writers-block/story-prompt-generator` with automated validation and coverage.
- The root `data/presets` folder is removed and no imports reference the deprecated packages.
- Documentation reflects the unified generator as the single source of truth for prompts and presets.
