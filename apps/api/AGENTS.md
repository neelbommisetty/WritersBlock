# WritersBlock API Agent Guidelines

These conventions apply to everything within `apps/api/`.

## Runtime & module patterns
- Keep all source files in TypeScript and respect the package's ESM configuration (`"type": "module"`).
- Prefer named exports for helpers and keep the default export reserved for the configured Hono app.
- Instantiate loggers with `createLogger` from `@writers-block/logger` and emit structured objects instead of interpolated strings.

## Service pattern & route organization
- Organize route handlers by domain in `src/services/`:
  - `services/utils.ts` - shared utility functions (cloning, parsing, formatting, query building)
  - `services/auth.ts` - authentication helpers (`ensureAuthenticated`, `respondUnauthenticated`, `respondForbidden`)
  - `services/{domain}/routes.ts` - route handlers for each domain (catalog, storySpark, storySparkHistory, sessions)
- Each route handler file exports named functions that accept `(c: Context)` and return `Response | Promise<Response>`
- Keep `server.ts` lean (~100-150 lines) by importing and mounting route handlers from service modules
- Move domain-specific Zod schemas to `{domain}/contract.ts` files (e.g., `storySparkHistory/contract.ts`)

## Routing & behaviour
- Mount new HTTP routes on the shared `app` instance in `src/server.ts` and return JSON payloads via `c.json(...)`.
- Create route handlers in appropriate `services/{domain}/routes.ts` files rather than inline in `server.ts`
- Validate request bodies with Zod schemas; extend `PromptRequestSchema`-style helpers rather than performing ad-hoc checks.
- Preserve unauthenticated access for catalog endpoints. Any route that mutates or generates prompts must gate access with the Clerk middleware helpers.
- When adding new analytics, funnel events through `capturePromptEvent`. Emit events for both success and failure paths, always including `route`, `method`, `durationMs`, and context-specific codes (`generationType`, `errorCode`, identifiers, etc.).

## Environment configuration
- Resolve configuration exclusively from environment variables. When introducing a new variable, provide clear error messaging, update `README.md`, and ensure tests cover missing-variable scenarios when behaviour changes.
- Use `bootstrapProviders.ts` to configure third-party model defaults; avoid duplicating provider setup logic elsewhere.

## Testing expectations
- Split tests by service domain in `src/__tests__/`:
  - `catalog.test.ts` - catalog route tests
  - `storySpark.test.ts` - story spark generation route tests
  - `storySparkHistory.test.ts` - history listing and update route tests
  - `sessions.test.ts` - session management and evaluation route tests
  - `server.test.ts` - health check and integration tests
- Use `__tests__/helpers.ts` for shared test utilities, base data fixtures, and mock setup functions
- Prefer exercising handlers through `app.request(...)` so middleware and analytics hooks are exercised.
- Use `vi.mock` to isolate external modules (Clerk, PostHog, story spark generator) and reset mocks between tests as demonstrated in existing suites.

## Tooling & scripts
- Update `package.json` scripts or dependencies only when necessary and keep workspace references (`workspace:*`) for internal packages.
- Run `pnpm lint --filter @writers-block/api`, `pnpm test --filter @writers-block/api`, and `pnpm typecheck --filter @writers-block/api` before submitting changes.
