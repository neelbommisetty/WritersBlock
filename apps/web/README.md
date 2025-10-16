# @writers-block/web

A Next.js 14 application that provides the WritersBlock frontend. It proxies all data access through the existing Hono API so we can reuse the shared prompt contracts.

## Getting started

```bash
pnpm install
pnpm --filter @writers-block/web dev
```

By default the app expects the API to be reachable at `http://localhost:4000`. Adjust `NEXT_PUBLIC_API_BASE_URL` if the backend runs elsewhere.

### Available scripts

- `pnpm --filter @writers-block/web dev` – run the Next.js development server.
- `pnpm --filter @writers-block/web build` – build the production bundle with `next build`.
- `pnpm --filter @writers-block/web start` – serve the production build.
- `pnpm --filter @writers-block/web lint` – run `next lint` against the app directory.
- `pnpm --filter @writers-block/web test` – execute the Convex-focused Vitest suites.
- `pnpm --filter @writers-block/web typecheck` – validate TypeScript types without emitting files.

All scripts are configured to work through Turborepo pipelines when invoked from the repository root.

## Environment variables

Copy `.env.local.example` to `.env.local` and tweak values as needed.

| Name | Default | Description |
| ---- | ------- | ----------- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000` | Base URL used by route handlers to reach the Hono API. |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | — | Publishable key for the Clerk instance backing authentication. |
| `NEXT_PUBLIC_POSTHOG_KEY` | — | Client key for sending analytics events to PostHog. |
| `NEXT_PUBLIC_POSTHOG_HOST` | `https://us.i.posthog.com` | Override the PostHog ingestion host (optional). |
| `CLERK_SECRET_KEY` | — | Server-side key consumed by Clerk middleware and server actions. |
| `CLERK_JWT_ISSUER_DOMAIN` | — | Issuer domain for your Clerk instance (e.g. `https://example.clerk.accounts.dev`) used by Convex to validate Clerk-issued tokens. |
| `CLERK_CONVEX_JWT_AUDIENCE` | `convex` | Audience configured in the Clerk JWT template that Convex accepts. |
| `NEXT_PUBLIC_CONVEX_URL` | — | URL to the Convex deployment used by the React client. |
| `CONVEX_DEPLOYMENT` | — | Deployment name used by the Convex CLI when pushing schema/functions. |

## Convex development

The frontend persists prompt builder state with Convex. Run the Convex tooling alongside Next.js to keep the generated client modules up to date:

```bash
pnpm --filter @writers-block/web convex:dev
```

Tips:

1. Authenticate with Convex (`pnpm --filter @writers-block/web convex login`) and set `CONVEX_DEPLOYMENT` before modifying any schema files.
2. Run `pnpm --filter @writers-block/web convex:dev -- --once` to regenerate `_generated` client files when you are not keeping the dev server running.
3. Push schema updates with `pnpm --filter @writers-block/web convex:push` once you are ready to deploy changes.

The Convex auth configuration expects Clerk to mint JWTs using the issuer stored in `CLERK_JWT_ISSUER_DOMAIN` and an audience matching `CLERK_CONVEX_JWT_AUDIENCE`. Create a dedicated Clerk JWT template named for Convex, enable it for your application, and copy the issuer + audience into your `.env.local` before testing authenticated mutations locally.

### Prompt history schema

The Convex schema introduces three tables to track prompt progress for each authenticated user:

- `users` retains the Clerk user linkage along with optional profile metadata so history entries can reference a stable identifier.
- `promptHistory` stores each generated prompt, the selected genre/plot point/world setting identifiers, and the workflow state. Timestamps capture when entries were created, updated, or last revisited. Indexes on `(userId, status)` and `(userId, isFavorite)` make it simple to group prompts by backlog, in-progress, completed, or favorites, while per-catalog indexes (`genreId`, `plotPointId`, `worldSettingId`) power filtered views.
- `promptComponents` snapshots the human-readable catalog details (name + description) that were used at generation time so historical prompts remain understandable even if presets change later.

Use `historyId` to join `promptComponents` with `promptHistory` when presenting a user's saved prompt along with its catalog context.

## Theming

Design tokens live in `theme.config.ts` and the associated CSS custom properties in `app/globals.css`.

- Update `theme.config.ts` to register new palettes or fonts. Each palette contains HSL tokens that feed Tailwind via CSS variables.
- When adding a palette, mirror the new token values within `globals.css` and wire it to the `ThemeProvider` value map.
- Fonts are registered using `next/font` in `app/layout.tsx`. Assign the generated `variable` to the CSS variable defined in the theme config so components pick it up automatically.

Global providers (`components/theme-provider.tsx`) rely on `next-themes` to toggle between the parchment (light) and ink (dark) palettes. The toggle component currently supports two options with a TODO stub for richer selectors once additional palettes ship.

## API proxy

The `app/api/*` route handlers forward requests to the Hono API. Any component that needs data should consume the typed helpers in `lib/api/client.ts`, ensuring we never duplicate prompt generation logic on the frontend.

## TODO

- Replace the manual Convex `_generated` stubs by running the Convex CLI and checking in the emitted clients.
- Add higher-level integration tests that exercise the prompt generator against a live Convex dev server.
- Replace placeholder navigation items with real routes.
