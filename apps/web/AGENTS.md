# WritersBlock Web Guidelines

## Scope
These rules apply to everything inside `apps/web/`.

## Architecture
- This app uses the Next.js 14 App Router. Treat files under `app/` as server components by default and only add `'use client'` when a component needs hooks, browser-only APIs, or interactive state.
- Keep API access funnelled through the helpers in `lib/api/` or the server proxy utilities in `lib/server/`; do not hand-roll `fetch` calls against the backend from random components.
- Prefer colocating route-specific logic inside the relevant folder beneath `app/` and shared presentation logic under `components/`.

## Code style
- Author all modules in TypeScript and export typed props. Use `readonly` for component props and object literals that should not be mutated (matching existing patterns).
- Use the `@/` path alias rather than long relative paths.
- When composing Tailwind classes, call the `cn` helper from `@/lib/utils` so utility classes dedupe correctly.
- Stick to shadcn/ui primitives located under `components/ui/` instead of creating bespoke button, input, or layout elements.
- Pull design tokens from `theme.config.ts` or existing CSS variables—avoid hardcoding colours or font families outside of the theme contract.

## Data & side effects
- Validate required environment variables in server components or utilities just like `app/layout.tsx` does; fail fast rather than silently degrading behaviour.
- When adding analytics, reuse the PostHog utilities in `components/posthog-provider.tsx` and `lib/analytics/` so configuration stays centralised, and have interactive flows emit both success and failure events with consistent naming (e.g. `prompt_history.*`, `prompt_generator.*`).

## Testing & verification
- After modifying this app run, at minimum, `pnpm --filter @writers-block/web lint` and `pnpm --filter @writers-block/web typecheck`. Add `pnpm --filter @writers-block/web test` once UI tests exist.
