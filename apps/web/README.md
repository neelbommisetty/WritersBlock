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
- `pnpm --filter @writers-block/web test` – execute `vitest run` (no suites yet; placeholder for future UI tests).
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
| `NEXT_PUBLIC_CONVEX_URL` | — | URL to the Convex deployment used by the React client. |
| `CONVEX_DEPLOYMENT` | — | Deployment name used by the Convex CLI when pushing schema/functions. |

## Convex development

The frontend ships with a Convex backend scaffold so we can start persisting prompt builder state. Run the Convex dev server alongside Next.js to populate the generated client modules:

```bash
pnpm --filter @writers-block/web convex:dev
```

This command expects you to authenticate with Convex and will write generated files under `apps/web/convex/_generated/`. Remember to push schema updates with `pnpm --filter @writers-block/web convex:push` before deploying.

## Theming

Design tokens live in `theme.config.ts` and the associated CSS custom properties in `app/globals.css`.

- Update `theme.config.ts` to register new palettes or fonts. Each palette contains HSL tokens that feed Tailwind via CSS variables.
- When adding a palette, mirror the new token values within `globals.css` and wire it to the `ThemeProvider` value map.
- Fonts are registered using `next/font` in `app/layout.tsx`. Assign the generated `variable` to the CSS variable defined in the theme config so components pick it up automatically.

Global providers (`components/theme-provider.tsx`) rely on `next-themes` to toggle between the parchment (light) and ink (dark) palettes. The toggle component currently supports two options with a TODO stub for richer selectors once additional palettes ship.

## API proxy

The `app/api/*` route handlers forward requests to the Hono API. Any component that needs data should consume the typed helpers in `lib/api/client.ts`, ensuring we never duplicate prompt generation logic on the frontend.

## TODO

- Build the interactive prompt builder UI.
- Add visual regression testing once components stabilise.
- Replace placeholder navigation items with real routes.
