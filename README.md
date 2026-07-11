# WritersBlock

> **Hosted service retired:** WritersBlock has no production web app or API endpoint. This public repository is retained as a source archive and for local experimentation only.

## Overview

WritersBlock is a TypeScript monorepo for an AI-assisted writing workspace. It helps writers generate story sparks from curated catalogs, draft against those sparks in a dedicated editor, save their progress, and run AI-powered draft evaluations. The project is technically interesting because the product experience is separated cleanly from the shared AI infrastructure: the web app, API, model routing, schema validation, and evaluation logic all live in distinct workspace packages.

The long-term direction is captured in [docs/north-star-vision.md](./docs/north-star-vision.md): WritersBlock should become Codex for creative writing, combining a writer-native desktop workspace with an open, extensible creative agent platform.

## Core Capabilities

- Generate story sparks from selected genre, plot point, and world setting combinations.
- Generate fully random story sparks from the same curated catalogs.
- Seed catalog data into Postgres from fallback JSON shipped with the API (`117` genres, `35` plot points, `36` world settings).
- Save authenticated story spark history with filtering, pagination, favorite toggling, and direct handoff into Story Forge.
- Draft in Story Forge with TipTap, stable session URLs, last-session lookup per spark, and autosave.
- Evaluate drafts with prompt-adherence scoring and next-step suggestions.
- Browse separate history views for saved story sparks and writing sessions.

## Architecture

WritersBlock is organized as a pnpm workspace managed by Turborepo.

- `libs/logger` provides shared logging primitives used across apps and packages.
- `libs/ai-core` defines the base model contract, middleware wrappers, timeout/retry helpers, and schema-driven JSON calling utilities.
- `libs/ai-providers` adapts OpenAI, Anthropic, and Gemini SDKs into shared model definitions, a registry, and a service router.
- `packages/story-spark-generator` contains the structured story spark generation workflow and its schemas.
- `packages/story-evaluation-engine` contains draft-adherence scoring, next-step suggestion generation, and optional quality evaluators.
- `apps/api` exposes the Hono API, handles Clerk auth, persists data with Prisma, seeds catalogs, and records PostHog events.
- `apps/web` contains the Next.js UI and server-side proxy routes that forward authenticated requests to the API.

At runtime, the flow is:

1. The web app calls local Next.js route handlers under `apps/web/app/api`.
2. Those route handlers exchange Clerk session state for authenticated backend requests.
3. The API validates input, loads catalog or session data from Prisma, calls the shared generator or evaluation packages, persists results, and emits analytics events.
4. Shared AI routing resolves which provider/model to use, then applies retry and logging middleware around the selected model.

One current implementation detail is worth calling out explicitly: the curated fallback catalog JSON lives under `apps/api/src/catalog/fallback`, not under `packages/story-spark-generator/src/presets`.

## Technical Highlights

- `ModelRouter` supports static, failover, round-robin, rotating-failover, and capability-based routing strategies.
- Provider definitions carry normalized metadata such as supported modes, cost tier, context window, release stage, and tags.
- `callJson` converts Zod schemas into JSON Schema, invokes models in JSON mode, parses the response, and validates it before domain code receives data.
- Story Forge autosave does not create a session until the user starts typing, then debounces saves, retries failures with exponential backoff, and forces a save before evaluation.
- Story spark history stores both foreign keys and component snapshots so previously saved sparks still have readable context even if catalog data changes later.
- The story-evaluation engine includes optional quality scoring behind `EVAL_QUALITY_LOGGING` for deeper inspection of adherence and next-step outputs.

## Tech Stack

- Node.js 22
- TypeScript
- pnpm workspaces
- Turborepo
- Next.js 16
- React 19
- Hono
- Prisma
- PostgreSQL / Neon
- Clerk
- PostHog
- TipTap
- Tailwind CSS
- shadcn/ui
- Radix UI
- Zod
- Rollup
- Vitest

## Getting Started

Use Node.js 22 and pnpm from the repository root.

```bash
pnpm install
pnpm build
```

Create local environment files:

```bash
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.local.example apps/web/.env.local
```

Then start the API and web app in separate terminals:

```bash
pnpm dev --filter @writers-block/api
pnpm dev --filter @writers-block/web
```

### Setup Caveats

- The Prisma schema in `apps/api/prisma/schema.prisma` currently reads `POSTGRES_PRISMA_URL`.
- Other repo docs and examples still reference `DATABASE_URL`.
- After copying `apps/api/.env.example`, make sure the actual Prisma connection string is available as `POSTGRES_PRISMA_URL`, because that is the env var Prisma is reading today.
- The web app requires Clerk environment variables. `apps/web/app/layout.tsx` throws at startup if `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` is missing.
- Story spark generation and draft evaluation require at least one provider key to be configured for the API (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GOOGLE_GEMINI_API_KEY`).
- PostHog is optional. Both apps safely degrade when analytics keys are absent.

## Project Structure

- `apps/api` - Hono API, Prisma persistence, auth, analytics, catalog seeding, and HTTP routes.
- `apps/web` - Next.js frontend, authenticated proxy routes, Story Forge UI, and history screens.
- `packages/story-spark-generator` - Story spark generation workflow and schemas.
- `packages/story-evaluation-engine` - Draft evaluation logic and output quality evaluators.
- `libs/ai-core` - Base model interfaces, middleware, timeout/retry helpers, and JSON schema utilities.
- `libs/ai-providers` - Provider adapters, model registry, service routing, and default model definitions.
- `libs/logger` - Shared logging utilities.
- `docs` - Product and workflow planning documents.
- `.changeset` - Changesets for tracked package and library changes.
