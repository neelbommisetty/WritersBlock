# WritersBlock

WritersBlock is being rebuilt as a local-first, revision-first desktop workspace for long-form writers. The product direction is in [the north-star vision](./docs/north-star-vision.md).

## Current foundation

This repository intentionally contains no runnable product surface yet. The deprecated hosted web app, API, database schema, AI routing, Story Spark, and Story Forge code were removed from `main` in preparation for the desktop MVP.

The next implementation work will establish the MVP product contract, the writing-project domain model, and a secure Electron application. New reusable code belongs in the workspace layout defined in [AGENTS.md](./AGENTS.md): `apps/` for applications, `packages/` for user-facing modules, and `libs/` for low-level shared libraries.

The binding behavior for the first vertical slice is in the [revision-first MVP product contract](./docs/revision-first-mvp-contract.md).

## Tooling

Use Node.js 22 and pnpm 10.19.0.

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
```

The foundation has no application packages or tests by design. Turborepo remains configured for the workspace packages introduced by the MVP tickets.

## Legacy web-product archive

The last complete legacy product is preserved at commit `304641bbbf689ed28e51690ddcd3c5f5a2477f76` in the immutable remote branch [`milestone/legacy-webapp-archive`](https://github.com/neelbommisetty/WritersBlock/tree/milestone/legacy-webapp-archive) and annotated tag `legacy-webapp-final`.

See [the archive note](./docs/legacy-webapp-archive.md) for the legacy setup commands, scope, and verification record.
