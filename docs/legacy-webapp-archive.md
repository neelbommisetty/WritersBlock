# Legacy web-product archive

The final legacy WritersBlock product is preserved at commit
`304641bbbf689ed28e51690ddcd3c5f5a2477f76`, published without history rewrite
as the remote `milestone/legacy-webapp-archive` branch and the annotated
`legacy-webapp-final` tag.

## What the archive contains

- `apps/web/`: the Next.js Story Spark and Story Forge web interface.
- `apps/api/`: the Hono, Prisma, PostgreSQL, Clerk, and PostHog backend.
- `packages/story-spark-generator/` and `packages/story-evaluation-engine/`:
  legacy product workflows.
- `libs/ai-core/`, `libs/ai-providers/`, and `libs/logger/`: dependencies used
  by that web product.

No files containing local credentials, generated credentials, local environment
configuration, or writer manuscripts were included in the archive commit.

## Reproducing the legacy product

Use Node.js 22 and pnpm 10.19.0, then run:

```bash
git checkout milestone/legacy-webapp-archive
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
```

The legacy apps also required the environment templates in `apps/api/` and
`apps/web/`, a PostgreSQL database, Clerk credentials, and at least one model
provider key.

## Verification record

The archive was inspected at the commit above. Its documented Node/pnpm range
is Node.js `>=22 <23` and pnpm `10.19.0`. Verification could not be completed
in the cleanup environment: the available runner uses Node.js 24 and pnpm 11,
and `pnpm install --frozen-lockfile` recursively re-ran the root `postinstall`
script (`turbo run workspace:prisma`) until interrupted. The initial
`pnpm build` was also blocked before compilation because its installed modules
were for a different runtime. Those are legacy tooling limitations, not carried
into the desktop foundation.

## Why it was deprecated

The hosted web app and its API-first architecture no longer match the product
direction: a local-first desktop workspace where writers own portable project
files, agent access is permissioned, and every revision is reviewable and
reversible. The archive remains available for historical reference only.
