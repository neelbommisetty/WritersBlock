# Desktop library stack

- Status: Accepted for the revision-first MVP
- Decision owner: NEE-30
- Last verified: 2026-07-12

This record defines the small, reviewed dependency set used by
`apps/desktop/`. Exact patch versions and the reproducible runtime baseline are
pinned in `config/desktop-toolchain-baseline.json`. A dependency outside this
record needs an architecture review before it enters the desktop app.

## Development, build, and packaging

Use the following compatible major lines:

| Concern            | Choice             | Compatible line | Responsibility                                                                 | Support and license signal                                          |
| ------------------ | ------------------ | --------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Desktop runtime    | `electron`         | 43.x            | Main process, sandboxed preload, and Chromium renderer runtime                 | Electron project; current release line; MIT                         |
| Electron build/dev | `electron-vite`    | 5.x             | Separate Vite builds and development lifecycle for main, preload, and renderer | Current 5.x release; TypeScript-oriented Electron/Vite project; MIT |
| Module bundler     | `vite`             | 7.x             | Renderer assets and the builds orchestrated by electron-vite                   | Vite project; maintained 7.x line; MIT                              |
| Packaging          | `electron-builder` | 26.x            | Produce the macOS application bundle and distributable artifacts               | Electron Userland project; current 26.x releases; MIT               |
| Runtime hardening  | `@electron/fuses`  | 2.x             | Disable Electron runtime capabilities that the packaged app does not use       | Electron project; current 2.x line; MIT                             |

The minimum shared development runtime is Node 22.16.0. Electron 43,
electron-vite 5, and Vite 7 all support that baseline. electron-vite 5 declares
Vite 5, 6, or 7 as peers, so Vite 8 is intentionally excluded until an
electron-vite release explicitly supports it. The machine-readable baseline
pins exact versions from these lines and the frozen-install gates prove them
together; compatible major ranges here are not permission to accept an
unreviewed upgrade.

Node 22 is the development, tooling, and source-compatibility runtime. The
current supported Electron 43 binary embeds its own newer Node runtime; a
packaged application does not use the developer machine's Node installation.
Selecting an end-of-life Electron merely to embed Node 22 would trade away
Chromium and Electron security updates, so the scaffold must instead prove that
shared code works in both the Node 22 toolchain and Electron's bundled runtime.

For the macOS-first MVP, electron-builder owns an instrumented unpacked `.app`
used by bridge smoke tests and a separate release-hardened `.app` used by native
launch checks. Distributable disk images and ZIP output are deferred. Signing,
notarization, publishing, and auto-update credentials are deployment work and
are not part of the scaffold. The accepted project-store decision uses Node's
built-in SQLite driver and does not add a native module; see
[`persistence-stack.md`](./persistence-stack.md).

### Why this split

electron-vite has one configuration surface for the three Electron execution
contexts and does not require Node access in the renderer. electron-builder is
used only after those production bundles exist. Neither tool changes the
application security boundary: privileged imports stay in main or the narrow
preload implementation, while the renderer receives an allowlisted API.

Electron recommends Forge as its general all-in-one packaging path. We are not
using Forge because the Forge Vite plugin is explicitly experimental and may
ship breaking changes in minor releases. Forge's pnpm guidance also requires a
repo-wide hoisted node linker for its packaging dependency traversal. The
revision-first MVP already requires Vite-oriented TypeScript builds, so
electron-vite plus electron-builder is the smaller stable path without changing
workspace linking semantics. A manual combination of Vite, Electron Packager,
signing tools, and makers was also rejected because it would make WritersBlock
own integration behavior that these maintained tools already provide.

## Security boundary the tools must preserve

The build stack does not grant capabilities. The scaffold enforces this data flow:

1. The React renderer imports browser-safe application code only. It has no
   Electron, Node, filesystem, process, or raw IPC imports.
2. A sandbox-compatible preload exposes one method per allowlisted command or
   event. It does not expose `ipcRenderer` or a generic `send` function.
3. The main process validates the sender and the runtime payload before calling
   the single privileged application-service boundary.
4. The window uses context isolation, renderer sandboxing, no Node integration,
   a restrictive content security policy, and explicit navigation/window-open
   restrictions.

These constraints follow Electron's security checklist and context-isolation
guidance; they apply regardless of the bundler or packager.

The preload must be emitted as one bundled CommonJS file. electron-vite notes
that sandboxed preloads cannot load arbitrary Node modules, while Electron ESM
preloads require an unsandboxed renderer. The scaffold must not disable the
sandbox for module-format convenience. Packaging applies and tests fuses that
disable unused Node-mode and CLI capabilities; the exact fuse set remains
visible in source control rather than relying on packager defaults.

## IPC validation, renderer state, and tests

Use the following compatible lines for the initial desktop application:

| Concern                           | Choice                                                   | Compatible line                                       | Responsibility                                                               | Support and license signal                                              |
| --------------------------------- | -------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| UI runtime                        | `react` and `react-dom`                                  | 19.x                                                  | Render the three desktop product spaces                                      | React project; maintained 19.x line; MIT                                |
| React type declarations           | `@types/react` and `@types/react-dom`                    | 19.2.x                                                | Strict React and DOM types without adding runtime capabilities               | DefinitelyTyped; maintained React 19 declarations; MIT                  |
| React transform                   | `@vitejs/plugin-react`                                   | 5.x                                                   | Official React integration for Vite                                          | Vite project; compatible with Vite 7; MIT                               |
| Utility styling                   | `tailwindcss` and `@tailwindcss/vite`                    | 4.3.x                                                 | Compile renderer-only utility classes and design tokens through Vite         | Tailwind Labs; maintained 4.x line; MIT                                 |
| Accessible UI primitives          | Four direct `@radix-ui/react-*` packages                 | Checkbox 1.3.x, Label 2.1.x, Select 2.3.x, Slot 1.3.x | Only the browser interaction primitives used by checked-in shadcn components | Radix UI project; React 19-compatible; MIT                              |
| Component variants and merging    | `class-variance-authority`, `clsx`, and `tailwind-merge` | 0.7.x / 2.1.x / 3.6.x                                 | Compose bounded shadcn component variants without renderer capabilities      | Maintained small TypeScript utilities; Apache-2.0 / MIT / MIT           |
| Interface icons                   | `lucide-react`                                           | 1.24.x                                                | Consistent accessible decorative and action icons                            | Lucide project; React 19-compatible; ISC                                |
| IPC runtime validation            | `zod`                                                    | 4.x                                                   | Strict request, response, event, and error DTO validation                    | TypeScript-first, zero-dependency project with active 4.x releases; MIT |
| Provider-neutral model runtime    | `ai`                                                     | 6.x                                                   | Typed language-model seam, bounded tool loop, cancellation, and usage        | Vercel-maintained TypeScript SDK; Apache-2.0                            |
| Initial direct model provider     | `@ai-sdk/openai`                                         | 3.x                                                   | Main-only OpenAI Responses transport without gateway routing                 | Vercel-maintained provider adapter; Apache-2.0                          |
| Unit and contract tests           | `vitest`                                                 | 4.1.x                                                 | Schemas, handlers, preload wrappers, reducers, and components                | Vitest's supported 4.x security-fix line; MIT                           |
| Instrumented Electron smoke tests | `playwright`                                             | 1.61.x                                                | Launch an unpacked test app and exercise the narrow bridge across processes  | Microsoft-maintained; Electron API is experimental; Apache-2.0          |

The machine-readable baseline pins the exact patches in
[`config/desktop-toolchain-baseline.json`](../../config/desktop-toolchain-baseline.json)
and verifies their engines, peer ranges, licenses, and repository declarations
offline through `pnpm verify:toolchain`. Keep Playwright on one reviewed minor
because its Electron API remains experimental. Its scope is a
small launch and bridge smoke suite, not broad UI automation: start the app,
verify the expected bridge surface, exercise one valid command and malformed or
unauthorized calls, and close cleanly. Native dialogs must sit behind an
injectable main-process adapter because Playwright cannot directly intercept
Electron's native dialog API. If this experimental integration proves flaky,
replace it through a new decision; do not carry a second Electron driver as a
fallback dependency.

Playwright's Electron transport requires the Node CLI inspect fuse. Its smoke
suite therefore runs only against an explicitly instrumented unpacked artifact
with `EnableNodeCliInspectArguments` enabled. The release packaging step creates
a separate artifact with that fuse disabled. The final hardened `.app` is
verified without Playwright: inspect its fuse state, spawn its native executable,
wait for the structured startup-ready signal, terminate it, and assert a clean
shutdown. Test and release artifacts use the same compiled application code;
only their reviewed fuse profiles differ.

Use Vitest as the smoke-suite runner and import Playwright's `_electron` API
from the direct `playwright` dependency. Do not add `@playwright/test`: its
public test entry point does not directly expose `_electron`, and relying on
its transitive `playwright` package would break pnpm's direct-dependency
discipline.

The version snapshot evaluated on 2026-07-11 was:

| Package                               | Evaluated version | Reviewed compatible range   |
| ------------------------------------- | ----------------- | --------------------------- |
| `electron`                            | 43.1.0            | Exact 43.x patch            |
| `electron-vite`                       | 5.0.0             | Compatible 5.x              |
| `vite`                                | 7.3.6             | Compatible 7.x only         |
| `electron-builder`                    | 26.15.3           | Compatible stable 26.x      |
| `@electron/fuses`                     | 2.1.3             | Compatible 2.x              |
| `react` and `react-dom`               | 19.2.7            | Matching compatible 19.x    |
| `@types/react`                        | 19.2.17           | Compatible 19.2.x           |
| `@types/react-dom`                    | 19.2.3            | Compatible 19.2.x           |
| `@vitejs/plugin-react`                | 5.2.0             | Compatible 5.x only         |
| `tailwindcss` and `@tailwindcss/vite` | 4.3.2             | Compatible 4.3.x            |
| `@radix-ui/react-checkbox`            | 1.3.7             | Compatible 1.3.x            |
| `@radix-ui/react-label`               | 2.1.11            | Compatible 2.1.x            |
| `@radix-ui/react-select`              | 2.3.3             | Compatible 2.3.x            |
| `@radix-ui/react-slot`                | 1.3.0             | Compatible 1.3.x            |
| `class-variance-authority`            | 0.7.1             | Compatible 0.7.x            |
| `clsx`                                | 2.1.1             | Compatible 2.1.x            |
| `tailwind-merge`                      | 3.6.0             | Compatible 3.6.x            |
| `lucide-react`                        | 1.24.0            | Compatible 1.24.x           |
| `ai`                                  | 6.0.224           | Compatible 6.x              |
| `@ai-sdk/openai`                      | 3.0.84            | Compatible 3.x              |
| `zod`                                 | 4.4.3             | Compatible 4.x              |
| `vitest`                              | 4.1.10            | Compatible 4.1.x            |
| `playwright`                          | 1.61.1            | Exact reviewed 1.61.x patch |

`@vitejs/plugin-react` 6 requires Vite 8, so it is excluded with Vite 8.
Electron and Playwright are pinned more narrowly because they ship or drive the
application runtime. The baseline may select a newer patch inside an allowed
range only after repeating the compatibility, license, clean-install, build,
and test checks. Moving outside a range is an architecture decision, not routine
package maintenance.

The compatibility verifier itself uses `semver` 7.8.5 (ISC) and
`@types/semver` 7.7.1 (MIT). They are repository-only development dependencies:
`semver` prevents bespoke or incorrect range parsing, while its official
DefinitelyTyped declarations keep the strict TypeScript verifier typed. Neither
is an application dependency or packaged into WritersBlock.

### Main-only model provider boundary

AI SDK Core owns the provider-neutral `LanguageModel` contract and the bounded
tool-loop primitive used by the desktop main process. The initial registry has
one reviewed entry: the direct `@ai-sdk/openai` Responses model
`gpt-5.4-mini`. It does not use AI Gateway, the OpenAI Agents SDK, or a
renderer-facing AI client. A future provider adds its AI SDK adapter and a
registry entry without changing project state, tools, or the runtime contract.

Provider construction is lazy. `OPENAI_API_KEY` is read only when a run resolves
the OpenAI model, remains in the main process, and is never copied into project
records or renderer contracts. Requests explicitly use `store: false`, disable
parallel provider tool calls, and leave AI SDK telemetry disabled. The MVP
profile allows one retry, eight agent steps, 45 seconds per model step, and 90
seconds total, with at most 4,000 output tokens per step. Streaming, gateway
routing, multiple providers, model failover, and provider observability remain
deferred.

AI SDK Core was selected because its maintained `LanguageModel`, provider
registry, Zod tool execution, cancellation, retry, and usage contracts remove
the provider-specific loop WritersBlock would otherwise own. Using the OpenAI
SDK directly would still require a bespoke cross-provider tool loop. The OpenAI
Agents SDK would make the first runtime and default tracing more OpenAI-specific;
LangChain and broader agent frameworks add orchestration surface the MVP does
not need. AI Gateway is also deferred because a second hosted routing and
credential service adds no capability to the current direct-key, one-provider
path. Future direct provider adapters can join the same AI SDK registry after
their own dependency and privacy review.

### IPC contract shape

Desktop IPC schemas are app-specific and initially live under
`apps/desktop/src/contracts/`; they do not need a speculative workspace package.
Each allowlisted operation has strict Zod schemas for its request and response,
and each event has a strict payload schema. Unknown keys, unbounded strings, and
unconstrained identifiers are rejected. Durable domain schemas that allow
forward-compatible unknown fields are not reused as privileged IPC boundaries.

The MVP Collaboration surface adds only `agent:run`, `agent:cancel`, and
`proposal:decide` named invoke channels. Sender authorization happens before strict request parsing;
main owns one active `AbortController`, maps the renderer's optional pinned
artifact range onto the fixed read-only workflow, and validates the completed
response before preload validates it again. The result DTO includes answer text
and bounded artifact title/version/range citations, but excludes provider/model
identity, usage, credentials, source hashes, excerpts, tool payloads, and raw
errors. Streaming, history loading, model selection, and generic agent IPC are
not part of this boundary.

The run request admits only the strict `ask | review | revise` mode
discriminator; it does not admit workflow instructions. Revise additionally
requires one non-empty pinned saved range. Main selects one of three fixed AI
SDK `Output.object` definitions backed by strict bounded Zod schemas. Ask validates
an answered-or-clarification result and formats explicit facts,
interpretations, and uncertainty. Review validates one to five consecutive
prioritized findings with rationale, uncertainty, and next action. Revise
validates only one bounded replacement and rationale; main re-reads the current
original text and constructs the immutable domain proposal, hunk, hashes,
provenance, citations, and fingerprint. WritersBlock
formats the validated object deterministically, requires exact collected
project citations for answered Ask and Review results, and persists the fixed
`ask@1` or `review@1` workflow reference with the visible output. A generalized
workflow registry, renderer prompt templates, semantic claim-to-citation links,
and multi-pass review remain deferred.

Successful result DTOs are discriminated as `response` or `proposal`. Proposal
results expose only bounded original/replacement/rationale text, artifact
title/version/range, proposal identity/status, citations, and common run
correlation fields. Fingerprints, hashes, provider/model data, usage, store
paths, and decision authority remain main-only. The strict `proposal:decide`
request carries only correlation, project, proposal, action, and an optional
bounded rejection reason. Main resolves the active proposal and delegates to
the store; the renderer cannot send replacement content, hashes, base versions,
result IDs, or generic decision authority. Same-action retries are idempotent,
stale and opposite decisions return bounded errors, acceptance reloads the
canonical artifact, and rejection leaves it unchanged. Revise itself never
changes canonical Markdown.

Work version history uses the separate fixed
`workspace:list-artifact-versions` and `workspace:restore-artifact-version`
channels. Listing projects at most 1,000 newest safe summaries with version ID,
ordinal, timestamp, current marker, and fixed source/source-ordinal data; it
never returns historical content or raw provenance. Restore requests carry only
project, artifact, source version, and exact expected current version. Main
generates IDs and time, and the store derives content, hash, origin, decision,
and result. Renderer state is identity-bound and ephemeral; a successful restore
reloads the canonical artifact and refetches history, while stale tokens cannot
refresh another selection. Historical preview, visual comparison, generic
version IPC, branching, and automatic rebase remain deferred.

The preload validates renderer arguments for fast feedback. The main process
then validates the request again after validating the sender, because the main
process is the authoritative security boundary. The receiver validates response
and event envelopes to detect contract drift. Validation failures cross the
bridge as plain serializable error DTOs, never as `ZodError`, Electron events,
or other class instances.

### Renderer state is deliberately dependency-free

Use React `useReducer` and context for ephemeral view and workflow state. The
main process and project store remain authoritative for persisted project state;
the renderer holds snapshots and in-progress UI state, not a second canonical
copy. Zustand, Redux Toolkit, XState, and query-cache libraries are deferred
until a measured rendering or coordination problem justifies one. If selector
granularity later becomes necessary, Zustand 5 is the first option to reassess,
not an approved dependency today.

Renderer presentation uses Tailwind 4 through its Vite plugin and a small
checked-in shadcn component layer backed by Radix primitives. This layer owns
styling, focus behavior, labeled form controls, and icons only; it does not own
project state, data fetching, IPC, persistence, or filesystem access. The
supporting variant and class-merging utilities are intentionally narrow and may
be replaced without changing renderer state or the durable project model.

### Test boundary

Vitest owns fast tests of pure contracts, sender authorization, handler
orchestration, preload wrappers, reducers, and components. Tests mock the
application-service boundary, not Electron's security behavior. Playwright owns
the few checks that require a real Electron main process, preload, renderer, and
instrumented unpacked output. A plain process harness owns the final hardened
application launch check. This keeps most failures deterministic while still
proving the health command and malformed-payload path across the actual bridge
without weakening the release fuse profile.

## Direct-dependency rule for the desktop app

The desktop app may use only the direct dependencies accepted in this record
and pinned by the machine-readable baseline. Normal transitive dependencies
selected by those packages are not separate architecture choices. Any
additional direct runtime, build, state,
IPC, test, packaging, logging, or native dependency requires this record to be
updated with its responsibility, compatibility range, support signal, license,
security-boundary effect, and rejected alternatives before it is installed.

This rule does not force every accepted package into the application. If a
package's responsibility is not exercised by checked-in behavior, omit it. In particular,
external state stores, query caches, auto-updaters, native modules, publishing
plugins, signing credential helpers, and secondary test drivers remain
deferred.

## Workspace and tooling integration

`apps/desktop` owns these dependencies and exposes workspace-local `dev`,
`build`, `typecheck`, `test`, `test:smoke`, and `package` scripts. Root commands
delegate to those scripts through Turbo. Keep pnpm's normal isolated linking;
internal domain or storage dependencies use `workspace:*`, and no tool may
require a repo-wide hoisted linker.

The `dev` task is persistent and non-cacheable. `build` emits the main, bundled
CommonJS preload, and renderer outputs. `package` depends on `build`, emits to a
declared release directory, and is non-cacheable because its application bundle
is platform-, architecture-, fuse-, and signing-environment-specific. Tests and
typechecking depend on the builds they consume and declare their normal Turbo
inputs and outputs.

Vite transpilation is not typechecking. Main, preload/contracts, and renderer
each use strict TypeScript configurations with the correct Node or DOM library
surface, and a separate `tsc --noEmit` or project-reference task must pass under
`pnpm typecheck`. Renderer TypeScript configuration must not include Node or
Electron ambient types.

CI configuration is not part of the current foundation and no GitHub Actions
workflow is checked in. Any future CI ticket must inherit Node 22.23.1, pnpm
10.34.5, frozen-lockfile installation, `pnpm verify:toolchain`, and the root
quality gates unless it first updates this decision and the machine-readable
baseline.

## Primary evidence

- [Electron security checklist](https://www.electronjs.org/docs/latest/tutorial/security)
- [Electron context-isolation guidance](https://www.electronjs.org/docs/latest/tutorial/context-isolation)
- [Electron process sandboxing](https://www.electronjs.org/docs/latest/tutorial/sandbox)
- [electron-vite prerequisites and execution contexts](https://electron-vite.org/guide/)
- [electron-vite development and sandboxed preload constraints](https://electron-vite.org/guide/dev.html)
- [electron-vite 5 package metadata and peer ranges](https://github.com/alex8088/electron-vite/blob/v5.0.0/package.json)
- [Electron Forge Vite plugin status](https://www.electronforge.io/config/plugins/vite)
- [Electron Forge pnpm installation constraint](https://www.electronforge.io/)
- [Electron packaging recommendation and alternatives](https://www.electronjs.org/docs/latest/tutorial/forge-overview)
- [electron-builder documentation](https://www.electron.build/docs/)
- [electron-builder monorepo and app-directory layout](https://www.electron.build/docs/contents/)
- [electron-builder macOS targets](https://www.electron.build/mac/)
- [Electron fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)
- [Zod requirements](https://zod.dev/)
- [React reducer and context guidance](https://react.dev/learn/scaling-up-with-reducer-and-context)
- [Vitest release support policy](https://main.vitest.dev/releases)
- [Electron automated-testing options](https://www.electronjs.org/docs/latest/tutorial/automated-testing)
- [Playwright Electron API and limitations](https://playwright.dev/docs/api/class-electron)
- [Playwright system requirements](https://playwright.dev/docs/intro)
- [AI SDK provider management](https://ai-sdk.dev/docs/ai-sdk-core/provider-management)
- [AI SDK tool calling and cancellation](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling)
- [AI SDK OpenAI Responses provider](https://ai-sdk.dev/providers/ai-sdk-providers/openai)

License files were checked directly for
[Electron](https://github.com/electron/electron/blob/main/LICENSE),
[electron-vite](https://github.com/alex8088/electron-vite/blob/master/LICENSE),
[Vite](https://github.com/vitejs/vite/blob/main/LICENSE),
[its React plugin](https://github.com/vitejs/vite-plugin-react/blob/main/LICENSE),
[electron-builder](https://github.com/electron-userland/electron-builder/blob/master/LICENSE),
[@electron/fuses](https://github.com/electron/fuses/blob/main/LICENSE),
[React](https://github.com/facebook/react/blob/main/LICENSE),
[React type declarations](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/LICENSE),
[Zod](https://github.com/colinhacks/zod/blob/main/LICENSE),
[AI SDK Core and OpenAI adapter](https://github.com/vercel/ai/blob/main/LICENSE),
[Vitest](https://github.com/vitest-dev/vitest/blob/main/LICENSE), and
[Playwright](https://github.com/microsoft/playwright/blob/main/LICENSE).
The verifier-only dependencies use the
[node-semver ISC license](https://github.com/npm/node-semver/blob/main/LICENSE)
and
[@types/semver MIT license](https://github.com/DefinitelyTyped/DefinitelyTyped/blob/master/LICENSE).

## Review outcome

The selected stack covers every concern required by the checked-in scaffold without
making renderer code privileged or introducing speculative application
infrastructure. The build and packaging responsibilities do not overlap, the
declared peer ranges intersect on Node 22.16+ and Vite 7, every selected package
has a permissive license, and each non-Electron dependency can be replaced
without changing the durable Writing Project model. The exact reproducible
baseline and its verifier are checked in and exercised by the root quality gates.
