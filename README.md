# WritersBlock

WritersBlock is being rebuilt as a local-first, revision-first desktop workspace for long-form writers. The product direction is in [the north-star vision](./docs/north-star-vision.md).

## Current foundation

This repository intentionally contains no runnable product surface yet. The deprecated hosted web app, API, database schema, AI routing, Story Spark, and Story Forge code were removed from `main` in preparation for the desktop MVP.

The revision-first product contract is approved, and the provider-, storage-,
and UI-independent Writing Project model lives in
[`libs/writing-project-domain`](./libs/writing-project-domain/README.md). The
next application milestone is a secure Electron desktop shell. New reusable
code belongs in the workspace layout defined in [AGENTS.md](./AGENTS.md):
`apps/` for applications, `packages/` for user-facing modules, and `libs/` for
low-level shared libraries.

The binding behavior for the first vertical slice is in the [revision-first MVP product contract](./docs/revision-first-mvp-contract.md).

The reviewed Electron, build, packaging, IPC, renderer-state, and test choices
for the desktop scaffold are recorded in the
[desktop library stack decision](./docs/architecture/desktop-library-stack.md).

## Tooling

Use Node.js 22.23.1 and pnpm 10.34.5. The supported development range remains
Node.js `>=22.12.0 <23`, but local development uses the exact `.nvmrc` patch.
Node type definitions stay on major 22; Electron's separately bundled runtime
is documented in the desktop stack decision.

Install and activate the pinned tools through nvm and Corepack:

```bash
nvm install
nvm use
corepack enable
corepack install
node --version
pnpm --version
```

Node 22's official distributions include Corepack. If a platform-specific Node
package omitted it, install the compatible userland release with
`npm install --global corepack@0.35.0`, then repeat `corepack enable` and
`corepack install`. The root `packageManager` field makes Corepack select the
repository's exact pnpm version.

```bash
pnpm install --frozen-lockfile
pnpm verify:toolchain
pnpm build
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
```

The exact, machine-checked desktop dependency snapshot is in
[`config/desktop-toolchain-baseline.json`](./config/desktop-toolchain-baseline.json).
`pnpm verify:toolchain` validates its Node engines, package policy ranges, peer
intersections, licenses, Electron bundled-runtime exception, and checked-in
workspace declarations without relying on live registry state.

CI workflows, including GitHub Actions, are intentionally deferred. If CI is
introduced later, it must use this same pinned Node and pnpm baseline and run
the documented frozen install and quality gates unless a newer architecture
decision replaces them.

The foundation has no application package yet. Turborepo builds and verifies
the shared domain library and will orchestrate the desktop and storage packages
introduced by later MVP tickets.

## Legacy web-product archive

The last complete legacy product is preserved at commit `304641bbbf689ed28e51690ddcd3c5f5a2477f76` in the immutable remote branch [`milestone/legacy-webapp-archive`](https://github.com/neelbommisetty/WritersBlock/tree/milestone/legacy-webapp-archive) and annotated tag `legacy-webapp-final`.

See [the archive note](./docs/legacy-webapp-archive.md) for the legacy setup commands, scope, and verification record.
