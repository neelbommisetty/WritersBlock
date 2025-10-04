# WritersBlock

WritersBlock is a multi-package workspace focused on rebuilding the prompt generation experience from the ground up. The repo currently hosts the core prompt-construction engine alongside JSON catalogs that seed genres, plot points, and world settings.

## Project structure

- [`package.json`](./package.json) configures a Node.js + TypeScript workspace with shared tooling (TypeScript, ESLint, Prettier, Vitest).
- [`libs/ai-core/`](libs/ai-core/) defines the shared LLM contract, middleware wrappers, and JSON validation helpers.
- [`libs/ai-providers/`](libs/ai-providers/) hosts vendor adapters, the shared model registry, and routing utilities that produce ready-to-call `BaseModel` instances.
- [`packages/prompt-core/`](packages/prompt-core/) contains the reusable `render_prompt` engine and its unit tests published as `@writers-block/prompt-core`.
- [`data/presets/`](data/presets/) stores the seed catalogs that drive the generator, split into `genres.json`, `plot-points.json`, and `world-settings.json`.
- [`packages/api/`](packages/api/) publishes the WritersBlock HTTP API that wraps `@writers-block/prompt-core` for server consumption.
- [`types/`](types/) stores workspace-wide ambient type declarations for third-party packages that ship without typings.

Additional foundational libraries belong under `libs/`, while user-facing packages (UI, API surfaces, tooling CLIs) should be added under `packages/` once they are scaffolded.

## Getting started

Install dependencies once at the root with **pnpm** and lean on the Turborepo-backed workspace scripts to coordinate dependency builds. The workspace targets **Node.js 22**—use an environment manager such as `nvm` or `fnm` to pin the runtime before installing dependencies. After installing dependencies, run a full workspace build so Turbo can hydrate its cache and each package emits its compiled outputs before you execute filtered commands or start a package dev server. Each package bundles its TypeScript sources with Rollup so the published artefacts ship ready-to-consume ESM and declaration files:

```bash
nvm use 22
pnpm install
pnpm build        # Runs cached builds for every package via Turborepo
pnpm test         # Executes each package's Vitest suite with caching
pnpm lint         # Runs ESLint in every workspace through Turborepo
pnpm typecheck    # Performs TypeScript checks across all workspaces
pnpm format       # Applies Prettier formatting across the workspace
pnpm dev          # Fans out each package's dev script in parallel through Turbo
pnpm dev:api      # Builds dependencies, then starts the API through Turbo filters
pnpm changeset    # Record release notes for modified packages
```

Local packages are referenced with `workspace:*` specifiers so `pnpm` always links to the in-repo sources. Turborepo's pipeline ensures that any package's `dev`, `test`, or `typecheck` target first builds and type-checks its dependencies, preventing "module not found" errors when declarations have not yet been emitted. Always prefer invoking package tasks through `pnpm turbo run …` so that Turbo coordinates dependency builds before the target package executes.

`pnpm test:watch` proxies `--watch` to every package test runner for faster feedback during development.

### Changeset workflow

Every commit that touches a package under `packages/` or a shared library under `libs/` must include a matching changeset so release notes stay aligned with the workspace history. Use `pnpm changeset` to scaffold the entry, select each affected package scope, and commit the generated markdown alongside your code. If a change spans multiple packages, include each scope in the same changeset so the release automation can determine version bumps correctly.

## Turborepo workflows

The workspace uses [Turborepo](https://turbo.build/) to coordinate package scripts and share build caches. Common commands can b
e invoked from the repository root:

```bash
# Build everything once and populate the cache (Rollup bundles are emitted to dist/)
pnpm build

# Re-run only the API build by scoping with a filter
pnpm run build -- --filter=@writers-block/api

# Build and type-check any workspace with dependency orchestration handled by Turbo
pnpm turbo run build -- --filter=@writers-block/ai-providers
pnpm turbo run typecheck -- --filter=@writers-block/prompt-core
pnpm turbo run build -- --filter=@writers-block/api

# Execute package tests with caching
pnpm test

# Target a single package's tests or lint step
pnpm run test -- --filter=@writers-block/prompt-core
pnpm run lint -- --filter=@writers-block/api

# Start the API dev server with dependency builds handled automatically
pnpm dev:api
```

Turborepo tracks the `dist/**` output from the Rollup builds so that subsequent runs can reuse cached artefacts whenever inputs
haven't changed. Filter flags are especially helpful for iterating on one package without re-running scripts for the entire wor
kspace.

## Model providers and routing

Large language model integrations live under [`libs/ai-core`](./libs/ai-core/) and [`libs/ai-providers`](./libs/ai-providers/):

- `@writers-block/ai-core` defines the lightweight [`BaseModel`](./libs/ai-core/src/core.ts) contract plus middleware such as retries, logging, and JSON schema helpers.
- `@writers-block/ai-providers` adapts vendor SDKs (OpenAI, Anthropic, and future providers) into `BaseModel` factories, registers them in a shared [`ModelRegistry`](./libs/ai-providers/src/registry.ts), and exposes a configurable [`ModelRouter`](./libs/ai-providers/src/router.ts).

Every service should obtain models through the router so failover and observability policies stay consistent across the workspace:

```ts
import { getModelFor } from '@writers-block/ai-providers';

const model = getModelFor('promptGen');
const result = await model.call({ prompt: 'Draft a mystery writing prompt.' });
```

The default `promptGen` route uses a failover chain (`openai.gpt-4o-mini` then `anthropic.claude-3.5-sonnet-latest`) with shared retry and logging middleware. Override the defaults by calling `registerServiceRoute('promptGen', …)` at service start-up or by passing an explicit model key to `getModelFor`. Environment variables (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) configure the bundled adapters when custom clients are not supplied.

## WritersBlock API (`@writers-block/api`)

The API wraps the `@writers-block/prompt-core` package so that future front-ends can request deterministic or random prompts over HTTP.

### Running the API locally

```bash
pnpm dev:api
# The server listens on http://localhost:4000 by default.
```

Set the `PORT` and `HOST` environment variables to override the listener.

### Available endpoints

#### `GET /prompt`

Generate a prompt from explicit catalog IDs. All three query parameters are required; `seed` is optional and defaults to a random seed that is returned in the payload.

```
/prompt?genreId=fantasy&plotPointId=plot_found_family&settingId=small_coastal_town&seed=42
```

Response:

```json
{
  "prompt": "…",
  "seed": 42,
  "genre": { "id": "fantasy", "name": "Fantasy", … },
  "plotPoint": { "id": "plot_found_family", … },
  "setting": { "id": "small_coastal_town", … }
}
```

#### `GET /random-prompt`

Generate a prompt by randomly sampling the catalogs. Optional `genreId`, `plotPointId`, or `settingId` query parameters lock a category to a specific entry before sampling the rest. An optional `seed` makes the sampling deterministic.

#### `POST /prompts/bulk`

Create a batch of prompts in one request. Supply catalog filters and sampling options in the JSON body:

```json
{
  "genreIds": ["fantasy", "mystery"],
  "plotPointIds": ["plot_found_family"],
  "mode": "random",
  "count": 6,
  "seed": 2025
}
```

The response includes an array of prompt payloads plus metadata describing the batch size, mode, and seed that was used.

#### `POST /prompts/random-bulk`

Generate several random prompts in a single call. The JSON body mirrors `/prompts/bulk`, but the sampling strategy is locked to
`random` and `count` defaults to one when omitted:

```json
{
  "count": 5,
  "seed": 99,
  "genreIds": ["fantasy"],
  "plotPointIds": ["plot_found_family"],
  "settingIds": ["small_coastal_town"]
}
```

The API returns prompt payloads plus metadata describing the actual batch size, sampling mode, and deterministic seed that was
used.

### Generating review batches

Use `pnpm run generate:prompts` to create large prompt samples for manual review or spreadsheet QA. The command
reads the JSON catalogs under `data/presets/`, generates prompts with deterministic seeds, and supports
multiple output formats:

```bash
# Generate 40 prompts with deterministic sampling and print a Markdown-friendly table
pnpm run generate:prompts -- --count 40 --seed 123

# Export a CSV batch ready for spreadsheet review
pnpm run generate:prompts -- --count 100 --format csv > prompts.csv

# Walk every combination of inputs exactly once
pnpm run generate:prompts -- --mode cartesian
```

## Prompt generator (`@writers-block/prompt-core`)

The `@writers-block/prompt-core` package exposes a `render_prompt` helper that blends together a genre, plot point, and world setting into a short narrative-ready prompt. The generator:

- Selects one of three micro-templates to structure the prose (scene-first, character lens, or atmospheric shift).
- Samples tone hints from the supplied `voiceHints`, `motifs`, `texture`, and `placeKeywords` arrays when available.
- Applies a lexical polish pass that fixes duplicate determiners, swaps repeated words with light synonyms, collapses extra whitespace, and prevents repeated setting titles at the top of the prompt.
- Supports deterministic output via a numeric `seed`, enabling reproducible prompts for the same inputs.

### Usage example

```ts
import { render_prompt } from '@writers-block/prompt-core';

const prompt = render_prompt(
  {
    genre: 'Mystery / Thriller',
    voiceHints: ['tight', 'observant'],
    motifs: ['secrets', 'alibis'],
  },
  {
    id: 'plot_secret_past',
    plotPoint: 'Secrets from the Past',
    premise: 'A hidden history resurfaces unexpectedly.',
    conflict: 'The revelation threatens relationships and stability.',
    novelty: 'traditional',
    stakes: 'If the truth spreads, reputations—and livelihoods—will fall.',
  },
  {
    setting: 'Elite University Campus',
    description: 'Ivy-choked halls, whispering libraries, and after-hours societies where ambition outlasts the lights.',
    worldTime: 'Modern',
    scale: 'Community / City',
    worldType: 'Realistic',
    texture: ['hushed', 'shadowed', 'orderly'],
    placeKeywords: ['quad', 'archive', 'faculty row', 'ivy'],
    worldRulesBlurb: 'Status counts as currency; silence costs extra.',
  },
  { seed: 7 },
);
```

The helper returns a natural 2–4 sentence prompt ready to display or store.

`@writers-block/prompt-core` now bundles the seed JSON catalogs inside its published artefact.
The package’s Rollup build copies `data/presets/*.json` into `dist/presets/` so downstream consumers can load prompt catalogs without relying on repository-relative paths. Use `pnpm run build -- --filter=@writers-block/prompt-core` to regenerate the bundle when the catalog data changes.

## Prompt preset schema

The JSON catalogs were extended with optional descriptive fields to give the generator richer vocabulary:

- **Genres** may now include `voiceHints` and `motifs` arrays alongside existing metadata, providing tonal adjectives and recurring themes.
- **Plot points** optionally expose a `stakes` string for hinting at consequences in the final sentence.
- **World settings** can provide `texture` adjectives, `placeKeywords` for concrete imagery, and a `worldRulesBlurb` summarizing how the location operates.

All new fields are optional; when absent the generator falls back to safe defaults to avoid gaps in the prose. Remember to document further schema changes here as new catalogs or packages join the workspace.
