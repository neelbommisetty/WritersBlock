# WritersBlock

WritersBlock is a storytelling playground and multi-package workspace dedicated to helping creators and readers grow together. The platform pairs a powerful prompt engine with community features so writers can experiment, learn, and share while readers discover new voices and support the artists they love. The product mission below anchors every technical decision—keep it top of mind when evaluating new contributions.

## For writers

- Spark inspiration through curated prompt catalogs and guided experimentation tools.
- Save favourite ideas, iterate on drafts, and track progress across writing sessions.
- Submit stories for blended AI plus peer feedback to refine craft and confidence.
- Share finished work with the community and surface donation links for direct support.

## For readers

- Discover emerging authors and new genres through curated story feeds.
- Save standout stories, share them with friends, and follow favourite writers.
- Encourage creators with thoughtful feedback or optional donations.

WritersBlock's codebase is organised as a TypeScript-first monorepo, with the `@writers-block/story-prompt-generator` package owning curated presets and AI orchestration. Everything else in the workspace consumes that source of truth.

## Project structure

- [`package.json`](./package.json) configures a Node.js + TypeScript workspace with shared tooling (TypeScript, ESLint, Prettier,
  Vitest).
- [`libs/ai-core/`](libs/ai-core/) defines the shared LLM contract, middleware wrappers, and JSON validation helpers.
- [`libs/ai-providers/`](libs/ai-providers/) hosts vendor adapters, the shared model registry, and routing utilities that produce
  ready-to-call `BaseModel` instances.
- [`packages/story-prompt-generator/`](packages/story-prompt-generator/) publishes the preset catalogs and AI orchestration
  helpers as `@writers-block/story-prompt-generator`.
- [`apps/api/`](./apps/api/) hosts the Hono-based HTTP API that exposes prompt generation and preset catalogs as `@writers-block/api`.
- [`types/`](types/) stores workspace-wide ambient type declarations for third-party packages that ship without typings.

Additional foundational libraries belong under `libs/`, while future user-facing packages (UI, APIs, tooling CLIs) should be added
under `packages/` once they are scaffolded.

## Getting started

Install dependencies once at the root with **pnpm** and lean on the Turborepo-backed workspace scripts to coordinate dependency
builds. The workspace targets **Node.js 22**—use an environment manager such as `nvm` or `fnm` to pin the runtime before installing
dependencies. After installing dependencies, run a full workspace build so Turbo can hydrate its cache and each package emits its
compiled outputs before you execute filtered commands or start a package dev server. Each package bundles its TypeScript sources
with Rollup so the published artefacts ship ready-to-consume ESM and declaration files:

```bash
nvm use 22
pnpm install      # postinstall hook runs Prisma generation for the API workspace
pnpm build        # Runs cached builds for every package via Turborepo
pnpm test         # Executes each package's Vitest suite with caching
pnpm lint         # Runs ESLint in every workspace through Turborepo
pnpm typecheck    # Performs TypeScript checks across all workspaces
pnpm format       # Applies Prettier formatting across the workspace
pnpm dev          # Fans out each package's dev script in parallel through Turbo
pnpm changeset    # Record release notes for modified packages
```

Local packages are referenced with `workspace:*` specifiers so `pnpm` always links to the in-repo sources. Turborepo's pipeline
ensures that any package's `dev`, `test`, or `typecheck` target first builds and type-checks its dependencies, preventing "module
not found" errors when declarations have not yet been emitted. Always prefer invoking package tasks through `pnpm turbo run …`
so that Turbo coordinates dependency builds before the target package executes.

`pnpm test:watch` proxies `--watch` to every package test runner for faster feedback during development.

## Quick start: run the API and web app

Follow these steps to get every service running on a fresh clone:

1. **Install dependencies** – ensure Node.js 22 is active (`nvm use 22`) and run `pnpm install` from the repository root.
2. **Prime the build cache** – execute `pnpm build` once so Turborepo emits artefacts for every workspace.
3. **Configure environment files** – copy `apps/api/.env.example` to `apps/api/.env` and `apps/web/.env.local.example` to `apps/web/.env.local`. Leave the defaults in place unless you need custom provider keys or a different API host.
4. **Start the API** – in one terminal run `pnpm dev --filter @writers-block/api`. The Hono server listens on [http://localhost:4000](http://localhost:4000) by default and exposes healthful catalog routes such as `/genres`.
5. **Start the web app** – in another terminal run `pnpm dev --filter @writers-block/web`. Next.js serves the UI on [http://localhost:3000](http://localhost:3000) and proxies API calls to the 4000 port through `NEXT_PUBLIC_API_BASE_URL`.
6. **Verify connectivity** – visit the web app or curl the API (`curl http://localhost:4000/genres`) to confirm the proxy is reaching the backend. Adjust `PORT` or `NEXT_PUBLIC_API_BASE_URL` only if you need to customise the topology.
7. **Review prompt history** – once you generate a few ideas, open [http://localhost:3000/prompt-history](http://localhost:3000/prompt-history) to favourite prompts, track progress, and filter by catalog.

### Logging defaults

Workspace logging is centralised through `@writers-block/logger`. Each service selects its verbosity at runtime—by default the API enables trace logging whenever `NODE_ENV !== 'production'`, while production builds fall back to `INFO`. Export `LOG_LEVEL` before invoking any script to override the default, or call `setLogLevel` programmatically when you need to adjust logging dynamically.

### Environment-aware caching

Turborepo now forwards deployment metadata and shared runtime secrets from `turbo.json`'s `globalEnv` list (for example `VERCEL_ENV`, Clerk keys, PostHog configuration, and model provider API keys). This keeps preview and production builds from sharing incompatible caches on Vercel. Whenever a new environment variable affects build output, append it to `globalEnv` so Turbo can scope caches correctly.

### Changeset workflow

Every commit that touches a package under `packages/` or a shared library under `libs/` must include a matching changeset so
release notes stay aligned with the workspace history. Use `pnpm changeset` to scaffold the entry, select each affected package
scope, and commit the generated markdown alongside your code. If a change spans multiple packages, include each scope in the same
changeset so the release automation can determine version bumps correctly.

## Turborepo workflows

The workspace uses [Turborepo](https://turbo.build/) to coordinate package scripts and share build caches. Common commands can be
invoked from the repository root:

```bash
# Build everything once and populate the cache (Rollup bundles are emitted to dist/)
pnpm build

# Re-run only the story prompt generator build by scoping with a filter
pnpm run build -- --filter=@writers-block/story-prompt-generator

# Build and type-check any workspace with dependency orchestration handled by Turbo
pnpm turbo run build -- --filter=@writers-block/ai-providers
pnpm turbo run typecheck -- --filter=@writers-block/story-prompt-generator

# Execute package tests with caching
pnpm test

# Target a single package's tests or lint step
pnpm run test -- --filter=@writers-block/story-prompt-generator
pnpm run lint -- --filter=@writers-block/story-prompt-generator
```

Turborepo tracks the `dist/**` output from the Rollup builds so that subsequent runs can reuse cached artefacts whenever inputs
haven't changed. Filter flags are especially helpful for iterating on one package without re-running scripts for the entire
workspace.

## Model providers and routing

Large language model integrations live under [`libs/ai-core`](./libs/ai-core/) and [`libs/ai-providers`](./libs/ai-providers/):

- `@writers-block/ai-core` defines the lightweight [`BaseModel`](./libs/ai-core/src/core.ts) contract plus middleware such as retries,
  logging, and JSON schema helpers.
- `@writers-block/ai-providers` adapts vendor SDKs (OpenAI, Anthropic, and future providers) into `BaseModel` factories, registers
  them in a shared [`ModelRegistry`](./libs/ai-providers/src/registry.ts), and exposes a configurable
  [`ModelRouter`](./libs/ai-providers/src/router.ts).

Every service should obtain models through the router so failover and observability policies stay consistent across the workspace:

```ts
import { getModelFor } from '@writers-block/ai-providers';

const model = getModelFor('promptGen');
const result = await model.call({ prompt: 'Draft a mystery writing prompt.' });
```

The default `promptGen` route now balances requests across `openai.gpt-4o-mini`,
`anthropic.claude-3.5-haiku-latest`, and `google.gemini-2.5-flash-lite` using a rotating failover
strategy. Each request starts with a different provider but still falls back to the other candidates
if the first attempt errors, keeping retry and logging middleware intact. Override the defaults by calling
`registerServiceRoute('promptGen', …)` at service start-up or by
passing an explicit model key from the `ModelKeyName` enum (for example
`ModelKeyName.OpenAIGpt5Pro` or `ModelKeyName.AnthropicClaude4SonnetLatest`) to opt into premium
GPT-5 and Claude Sonnet tiers. Environment variables (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`)
configure the bundled adapters when custom clients are not supplied.

## Database (Prisma + Neon)

Prompt history now lives in a Neon-hosted Postgres database that Prisma manages for the API. Neon's
always-free tier (500 MB storage, three branches, one compute up to 20 GB/mo) is enough for local
development and preview deployments, while production can graduate to a paid compute size without
changing tooling.

- Create a Neon project, keep `main` for production data, and add a `dev` branch for day-to-day
  development. Optionally create a dedicated `shadow` branch that Prisma can use when running
  `prisma migrate dev`.
- Copy the pooled connection string for each branch with `sslmode=require`. Store the development
  URI in `apps/api/.env` as `DATABASE_URL`. When you need a dedicated shadow database for
  `prisma migrate dev`, pass `--override shadow-database-url="postgres://..."` to the Prisma CLI or
  export `PRISMA_SHADOW_DATABASE_URL` before running the command.
- Prompt records reference Clerk directly by persisting the `clerkUserId` string on each row instead
  of duplicating profile data in a local `User` table. Introduce a dedicated profile table later if you
  need to store non-Clerk metadata (for example difficulty preferences or personalization flags).
- Generate Prisma types whenever `apps/api/prisma/schema.prisma` changes with
  `pnpm --filter @writers-block/api prisma:generate` (this command runs automatically before the API
  package's `build` and `typecheck` scripts, but it's handy to trigger manually after editing the schema).
- Apply migrations from `apps/api/prisma/migrations` locally and in CI using
  `pnpm --filter @writers-block/api prisma:migrate`. The command runs against whatever branch your
  `DATABASE_URL` targets, making it trivial to spin up preview environments via Neon branching.
- Import the shared Prisma client from `apps/api/src/db/client.ts` inside API route handlers to reuse
  a single connection per process. Development builds log Prisma queries so you can verify what each
  endpoint executes.
- Seed catalog tables with the bundled fallback data by running
  `pnpm --filter @writers-block/api db:seed` after provisioning a new database.

When onboarding a teammate, point them at Neon's dashboard so they can create personal branches for
experiments. Once ready to promote schema changes, commit the updated Prisma schema and generated SQL
so `prisma:migrate` stays deterministic across environments.

## Story prompt generator (`@writers-block/story-prompt-generator`)

The story prompt generator package now focuses solely on the AI workflow. It exports:

- Zod schemas and TypeScript types that describe prompt catalog records.
- The `generatePrompt` helper used by hosted experiences.

Catalog data is persisted in the API database and seeded from fallback JSON during API startup. Retrieve presets through
`@writers-block/api` (or the underlying Prisma models), then pass the selected records into `generatePrompt`.

Refer to the [package README](./packages/story-prompt-generator/README.md) for detailed usage examples and exported types.

## API server (`@writers-block/api`)

The API workspace under [`apps/api/`](./apps/api/) exposes a Hono-powered HTTP surface around the story prompt generator. Use the shared Turbo scripts to develop and test the service:

```bash
pnpm dev --filter @writers-block/api        # Run the Hono dev server with ts-node
pnpm test --filter @writers-block/api       # Execute the Vitest suite
pnpm lint --filter @writers-block/api       # Lint the API sources
pnpm typecheck --filter @writers-block/api  # Type-check the API
```

Set `PORT` to override the default `4000` listener when running locally. The server mounts the following routes:

- `GET /genres` – returns `{ "genres": Genre[] }` using the preset accessor.
- `GET /plot-points` – returns `{ "plotPoints": PlotPoint[] }`.
- `GET /world-settings` – returns `{ "worldSettings": WorldSetting[] }`.
- `POST /prompt` – accepts JSON `{ genreId, plotPointId, worldSettingId }` with optional `includeHint`. The endpoint validates each id, returning `400` errors with `{ error: { code, message } }` when lookups fail, and responds with `{ prompt, genre, plotPoint, worldSetting, history }` on success. The `history` payload captures the persisted prompt record tied to the Clerk user.
- `GET /prompt/random` – samples a random genre, plot point, and world setting before delegating to `generatePrompt`, returning the same payload shape (including `history`) as the deterministic route.
- `GET /prompt/history` – lists prompt history for the authenticated user. Supply `status`, `favorite`, `genreId`, `plotPointId`, or `worldSettingId` query parameters to filter, and add `group=collection` to receive grouped results by status (`inProgress`, `completed`, `backlog`, `archived`). Combine with `favorite=true` to focus on starred prompts without changing the response shape.
- `PATCH /prompt/history/:historyId` – updates the `status` and/or `isFavorite` flags for a specific prompt history record owned by the authenticated user.

Refer to [`apps/api/README.md`](./apps/api/README.md) for expanded examples or response payload samples as the service grows.

## Web app (`@writers-block/web`)

The Next.js frontend under [`apps/web/`](./apps/web/) consumes the API through proxy route handlers so prompt generation logic
stays on the server. Tailwind CSS and shadcn/ui provide the component foundation, while `next-themes` manages the parchment
(light) and ink (dark) palettes configured via CSS custom properties.

```bash
pnpm dev --filter @writers-block/web        # Start the Next.js development server
pnpm lint --filter @writers-block/web       # Run next lint with workspace settings
pnpm typecheck --filter @writers-block/web  # Validate TypeScript types
pnpm build --filter @writers-block/web      # Create the production build
```

Copy [`apps/web/.env.local.example`](./apps/web/.env.local.example) to `.env.local` and adjust `NEXT_PUBLIC_API_BASE_URL` if the
API is not running on `http://localhost:4000`. The app shell currently ships with a placeholder dashboard and TODO markers for
the upcoming prompt builder.

### Prompt history dashboard

Visit `/prompt-history` in the web app to review saved prompts. The page lets writers:

- Toggle favourites with a single click.
- Move prompts between `Backlog`, `In progress`, `Completed`, and `Archived` states.
- Switch between a flat list and grouped collections by status (`In progress`, `Completed`, `Backlog`, `Archived`). Use the favourites toggle to filter within either view.
- Filter prompts by catalog (`genre`, `plot point`, `world setting`) or favourite status to focus on the next writing session.

All interactions forward to the API endpoints above so progress stays in sync across devices and future clients.


## Prompt preset schema

The database-backed catalogs share a lean, fully required shape so downstream consumers can rely on consistent fields:

- **Genres** expose `id`, `name`, and `description`.
- **Plot points** expose `id`, `plotPoint`, `premise`, `conflict`, and `novelty`.
- **World settings** expose `id`, `name`, `description`, `worldTime`, `scale`, `worldType`, and `novelty`.

Document further schema changes here as new catalogs or packages join the workspace.
