# WritersBlock

WritersBlock is being rebuilt as a local-first, revision-first desktop workspace for long-form writers. The product direction is in [the north-star vision](./docs/north-star-vision.md).

## Current foundation

The deprecated hosted web app, API, database schema, AI routing, Story Spark,
and Story Forge code were removed from `main` in preparation for the desktop
MVP. `apps/desktop` now contains the runnable Electron scaffold: an isolated
main process, a bundled CommonJS preload, and a browser-only React renderer.
It renders the semantic Project, Work, and Collaboration shell with typed
desktop health, a writer-facing create/open/import onboarding flow, editable
import review, a grouped project navigator, and a minimal raw Markdown artifact
editor with stable cross-space selection, honest unavailable states, and generic
recovery UI. Collaboration now shows the saved active artifact and exact
selection, offers explicit Ask, Review, and Revise modes, supports cancellation and
retry, keeps the last completed result visible across space switches, and
navigates bounded artifact/range citations back to Work. Ask separates confirmed
facts, interpretation, and uncertainty; Review returns a short prioritized set
of findings with concrete next actions; Revise creates one immutable proposal
for the saved selected range while leaving the manuscript unchanged. The writer
can inspect its whole original/proposed comparison, rationale, uncertainty, and
citations, then accept or reject it. Acceptance creates a new immutable artifact
version; rejection leaves manuscript history unchanged. Work also exposes a
bounded metadata-only version history where the writer can restore an earlier
version as a new current version without deleting any intervening history.

The main process also owns a project-scoped AI SDK runtime. It uses AI SDK
Core's provider-neutral tool loop and registry with one direct OpenAI Responses
adapter (`gpt-5.4-mini`), exposes only the bounded list/read/search project
tools, and persists a successful conversation, writer instruction, run, and
assistant message atomically. The provider runtime stays main-only; the named
`agent:run` and `agent:cancel` application-service capabilities map a strict
renderer request onto it, while the separate `proposal:decide` capability
delegates explicit writer decisions to the active project store. Provider SDKs,
credentials, tools, usage, and model
identity remain main-only. Adding a future provider is an adapter and
registry-entry change rather than a rewrite of project tools or run semantics.
AI SDK structured output plus strict Zod schemas validate the two answer shapes
and the bounded revision shape before WritersBlock formats and persists visible
evidence; this is not a
generalized workflow or prompt-authoring framework.

The revision-first product contract is approved, and the provider-, storage-,
and UI-independent Writing Project model lives in
[`libs/writing-project-domain`](./libs/writing-project-domain/README.md). The
strict portable manifest, create/open/close lifecycle, read repositories,
serialized Markdown/version writes, whole-proposal decisions, crash-safe version restoration, deterministic external-file reconciliation,
checked built-in SQLite schema, bounded literal artifact search, atomic
successful agent history and revision proposals, durable proposal staleness,
verified local recovery, and bounded lifecycle
checkpoints live in
[`libs/writing-project-store`](./libs/writing-project-store/README.md). The
bounded, non-destructive Markdown/plain-text onboarding scanner and conservative
artifact-type suggestions live in
[`packages/project-import`](./packages/project-import/README.md). The
desktop shell now runs through a sandboxed, context-isolated process boundary
with a traversal-safe custom protocol, restrictive CSP, typed preload bridge,
default-deny navigation and permission policy, and window-scoped native
directory grants for create, open, and import onboarding. Renderer requests use
opaque one-shot grants and import item IDs; import-source content, local paths,
hashes, SQLite, and raw Electron capabilities remain main-process only. The Work
space can request a bounded content-free active-artifact index, read one exact
selected Markdown artifact, and explicitly save its draft through separate
named bridges. Main constructs the next immutable domain version and delegates
the durable Markdown/SQLite write to the store coordinator. Import
destinations use an explicit parent-folder grant plus a validated new directory
name so atomic publication still targets an absent final directory. New reusable code belongs
in the workspace layout defined in [AGENTS.md](./AGENTS.md):
`apps/` for applications, `packages/` for user-facing modules, and `libs/` for
low-level shared libraries.

The binding behavior for the first vertical slice is in the [revision-first MVP product contract](./docs/revision-first-mvp-contract.md).

Desktop onboarding adds the strict operational event families
`desktop.directory.selection.*`, `desktop.import.preview.*`,
`desktop.import.confirm.*`, and `desktop.import.cancel.*`. These events use
fixed `INVOKE` routes and contain only duration, outcome, bounded error codes,
directory-import counts, selection state, and a project ID when one exists.
They never include paths, directory labels, request/grant/preview IDs, hashes,
project or manuscript prose, raw errors, or credentials.

Artifact inventory, reads, and saves use the separate `desktop.artifact.list.*`,
`desktop.artifact.read.*`, and `desktop.artifact.save.*` event families. They
record only duration, outcome, fixed route/method, bounded count/state/status,
or safe error code—never artifact identity, type, title, path, or content.

Artifact history and restoration use `desktop.artifact.history.list.*` and
`desktop.artifact.version.restore.*`. They record only duration, outcome,
bounded count/truncation/status, or a safe error code—never version identities,
source details, content, hashes, paths, or decision and proposal data.

Model calls use `desktop.agent.run.succeeded`, `.failed`, and `.cancelled` on
the fixed main-only `agent:run` route. These events contain duration, outcome,
and a fixed error code only. AI SDK telemetry is disabled, OpenAI response
storage is disabled, and credentials, instructions, sources, tool payloads,
usage, provider/model names, and output never enter operational events.

Whole-proposal decisions use `desktop.proposal.decision.succeeded` and `.failed`
on the fixed `proposal:decide` route. They record only duration, outcome, action,
and a safe error code, never proposal text, decision reasons, citations, local
paths, or project identifiers.

The reviewed Electron, build, packaging, IPC, renderer-state, and test choices
for the desktop scaffold are recorded in the
[desktop library stack decision](./docs/architecture/desktop-library-stack.md).
That record also owns the renderer-only Tailwind, shadcn/Radix primitive, icon,
and class-composition dependencies used by onboarding.
The accepted portable Markdown plus built-in SQLite storage boundary is recorded
in the [persistence stack decision](./docs/architecture/persistence-stack.md).
The main-only active-project ownership and opaque renderer grant contract is
recorded in the
[project onboarding boundary](./docs/architecture/project-onboarding-boundary.md).
Provider-facing project context stays behind a separate main-only,
active-project-bound facade that lists artifact identities, reads exact retained
version ranges, and returns bounded search snippets with UTF-16 citation ranges.
It is not exposed through preload or renderer IPC.
The renderer receives only the completed answer identifiers, text, and bounded
artifact-title/range citations through the named Collaboration bridge.

For local development, an ignored repository-root `.env.local` may provide
`OPENAI_API_KEY`; only the non-packaged Electron main process loads it. Missing
provider configuration does not affect create, open, edit, save, or other
offline project workflows. Packaged credential storage and provider onboarding
UI remain later MVP work.

## Tooling

Use Node.js 22.23.1 and pnpm 10.34.5. The supported development range remains
Node.js `>=22.16.0 <23`, but local development uses the exact `.nvmrc` patch.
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
workspace declarations without relying on live registry state. It also runs a
temporary cross-runtime SQLite/WAL/FTS5/backup compatibility probe using the
pinned Node and Electron runtimes. The store package's deterministic portability
fixture separately exercises its public create/write/close/copy/reopen contract
and common external Markdown changes; see its README for the safe-copy rules and
scenario matrix.

CI workflows, including GitHub Actions, are intentionally deferred. If CI is
introduced later, it must use this same pinned Node and pnpm baseline and run
the documented frozen install and quality gates unless a newer architecture
decision replaces them.

Turborepo builds and verifies both shared libraries and the desktop workspace.
Run the desktop shell during development with:

```bash
pnpm --filter @writers-block/desktop dev
```

### Desktop packaging and verification

The current desktop packaging workflow is macOS-first and local-only. It does
not sign, notarize, publish, auto-update, or run in CI. Install and prime the
workspace with the pinned toolchain before packaging:

```bash
pnpm install --frozen-lockfile
pnpm build
```

Two ASAR profiles are available:

```bash
# Playwright-capable unpacked app; main-process CLI inspection is enabled.
pnpm --filter @writers-block/desktop package:instrumented

# Unsigned hardened unpacked app; main-process CLI inspection is disabled.
pnpm --filter @writers-block/desktop package:release
```

Both profiles apply the same reviewed Electron fuses apart from that inspection
switch. Outputs live under `apps/desktop/release/instrumented/` and
`apps/desktop/release/hardened/` and are ignored by Git.

Run the packaged end-to-end smoke against only the instrumented profile:

```bash
pnpm test:smoke
```

The smoke rebuilds the app, launches it through Playwright, and verifies the
typed health bridge, renderer isolation, all three workspace spaces,
navigation/window denial, console and CSP cleanliness, and clean close.

Verify the hardened profile separately without Playwright:

```bash
pnpm --filter @writers-block/desktop verify:release
```

That command rebuilds the hardened app, inspects its ASAR integrity metadata and
fuses, launches the native executable, waits for the privacy-safe
`desktop.startup.succeeded` JSON line, and verifies graceful termination. This
unsigned/ad-hoc artifact is suitable for local MVP verification only; signed,
notarized distribution remains a later release task.

## Legacy web-product archive

The last complete legacy product is preserved at commit `304641bbbf689ed28e51690ddcd3c5f5a2477f76` in the immutable remote branch [`milestone/legacy-webapp-archive`](https://github.com/neelbommisetty/WritersBlock/tree/milestone/legacy-webapp-archive) and annotated tag `legacy-webapp-final`.

See [the archive note](./docs/legacy-webapp-archive.md) for the legacy setup commands, scope, and verification record.
