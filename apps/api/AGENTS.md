# WritersBlock API Agent Guidelines

These conventions apply to everything within `apps/api/`.

## Runtime & module patterns
- Keep all source files in TypeScript and respect the package's ESM configuration (`"type": "module"`).
- Prefer named exports for helpers and keep the default export reserved for the configured Hono app.
- Instantiate loggers with `createLogger` from `@writers-block/logger` and emit structured objects instead of interpolated strings.

## Routing & behaviour
- Mount new HTTP routes on the shared `app` instance in `src/server.ts` and return JSON payloads via `c.json(...)`.
- Validate request bodies with Zod schemas; extend `PromptRequestSchema`-style helpers rather than performing ad-hoc checks.
- Preserve unauthenticated access for catalog endpoints. Any route that mutates or generates prompts must gate access with the Clerk middleware helpers.
- When adding new analytics, funnel events through `capturePromptEvent`. Emit events for both success and failure paths, always including `route`, `method`, `durationMs`, and context-specific codes (`generationType`, `errorCode`, identifiers, etc.).

## Environment configuration
- Resolve configuration exclusively from environment variables. When introducing a new variable, provide clear error messaging, update `README.md`, and ensure tests cover missing-variable scenarios when behaviour changes.
- Use `bootstrapProviders.ts` to configure third-party model defaults; avoid duplicating provider setup logic elsewhere.

## Testing expectations
- Cover new behaviour with Vitest tests in `src/__tests__/`. Prefer exercising handlers through `app.request(...)` so middleware and analytics hooks are exercised.
- Use `vi.mock` to isolate external modules (Clerk, PostHog, story prompt generator) and reset mocks between tests as demonstrated in existing suites.

## Tooling & scripts
- Update `package.json` scripts or dependencies only when necessary and keep workspace references (`workspace:*`) for internal packages.
- Run `pnpm lint --filter @writers-block/api`, `pnpm test --filter @writers-block/api`, and `pnpm typecheck --filter @writers-block/api` before submitting changes.
