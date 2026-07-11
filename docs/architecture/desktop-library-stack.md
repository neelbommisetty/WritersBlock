# Desktop library stack

- Status: Accepted for the revision-first MVP
- Decision owner: NEE-30
- Last verified: 2026-07-11

This record defines the small, reviewed dependency set that may be used to
scaffold `apps/desktop/`. Exact patch versions and the reproducible runtime
baseline are pinned and exercised by NEE-31. A dependency outside this record
needs an architecture review before it enters NEE-8.

## Development, build, and packaging

Use the following compatible major lines:

| Concern            | Choice             | Compatible line | Responsibility                                                                 | Support and license signal                                          |
| ------------------ | ------------------ | --------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| Desktop runtime    | `electron`         | 43.x            | Main process, sandboxed preload, and Chromium renderer runtime                 | Electron project; current release line; MIT                         |
| Electron build/dev | `electron-vite`    | 5.x             | Separate Vite builds and development lifecycle for main, preload, and renderer | Current 5.x release; TypeScript-oriented Electron/Vite project; MIT |
| Module bundler     | `vite`             | 7.x             | Renderer assets and the builds orchestrated by electron-vite                   | Vite project; maintained 7.x line; MIT                              |
| Packaging          | `electron-builder` | 26.x            | Produce the macOS application bundle and distributable artifacts               | Electron Userland project; current 26.x releases; MIT               |
| Runtime hardening  | `@electron/fuses`  | 2.x             | Disable Electron runtime capabilities that the packaged app does not use       | Electron project; current 2.x line; MIT                             |

The minimum shared development runtime is Node 22.12.0. Electron 43,
electron-vite 5, and Vite 7 all support that baseline. electron-vite 5 declares
Vite 5, 6, or 7 as peers, so Vite 8 is intentionally excluded until an
electron-vite release explicitly supports it. NEE-31 must pin exact versions
from these lines and prove them together from a clean install; compatible major
ranges here are not permission to accept an unreviewed upgrade.

Node 22 is the development, tooling, and source-compatibility runtime. The
current supported Electron 43 binary embeds its own newer Node runtime; a
packaged application does not use the developer machine's Node installation.
Selecting an end-of-life Electron merely to embed Node 22 would trade away
Chromium and Electron security updates, so the scaffold must instead prove that
shared code works in both the Node 22 toolchain and Electron's bundled runtime.

For the macOS-first MVP, electron-builder owns an unpacked `.app` used by launch
smoke tests plus a DMG distributable. ZIP output is deferred until an update
channel needs it. Signing, notarization, publishing, and auto-update credentials
are deployment work and are not added to the scaffold. Native modules are also
deferred until a concrete storage decision requires one.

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

The build stack does not grant capabilities. NEE-8 must enforce this data flow:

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
sandbox for module-format convenience. After packaging, NEE-8 must apply and
test fuses that disable unused Node-mode and CLI capabilities; the exact fuse
set remains visible in source control rather than relying on packager defaults.

## IPC validation, renderer state, and tests

Use the following compatible lines for the initial desktop application:

| Concern                       | Choice                  | Compatible line | Responsibility                                                             | Support and license signal                                              |
| ----------------------------- | ----------------------- | --------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| UI runtime                    | `react` and `react-dom` | 19.x            | Render the three desktop product spaces                                    | React project; maintained 19.x line; MIT                                |
| React transform               | `@vitejs/plugin-react`  | 5.x             | Official React integration for Vite                                        | Vite project; compatible with Vite 7; MIT                               |
| IPC runtime validation        | `zod`                   | 4.x             | Strict request, response, event, and error DTO validation                  | TypeScript-first, zero-dependency project with active 4.x releases; MIT |
| Unit and contract tests       | `vitest`                | 4.1.x           | Schemas, handlers, preload wrappers, reducers, and components              | Vitest's supported 4.x security-fix line; MIT                           |
| Packaged Electron smoke tests | `@playwright/test`      | 1.61.x          | Launch a real app and exercise the narrow bridge across process boundaries | Microsoft-maintained; Electron API is experimental; Apache-2.0          |

NEE-31 pins exact patches after verifying them together. Keep Playwright on one
reviewed minor because its Electron API remains experimental. Its scope is a
small launch and bridge smoke suite, not broad UI automation: start the app,
verify the expected bridge surface, exercise one valid command and malformed or
unauthorized calls, and close cleanly. Native dialogs must sit behind an
injectable main-process adapter because Playwright cannot directly intercept
Electron's native dialog API. If this experimental integration proves flaky,
replace it through a new decision; do not carry a second Electron driver as a
fallback dependency.

### IPC contract shape

Desktop IPC schemas are app-specific and initially live under
`apps/desktop/src/contracts/`; they do not need a speculative workspace package.
Each allowlisted operation has strict Zod schemas for its request and response,
and each event has a strict payload schema. Unknown keys, unbounded strings, and
unconstrained identifiers are rejected. Durable domain schemas that allow
forward-compatible unknown fields are not reused as privileged IPC boundaries.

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

### Test boundary

Vitest owns fast tests of pure contracts, sender authorization, handler
orchestration, preload wrappers, reducers, and components. Tests mock the
application-service boundary, not Electron's security behavior. Playwright owns
the few checks that require a real Electron main process, preload, renderer, and
packaged output. This keeps most failures deterministic while still proving the
health command and malformed-payload path across the actual bridge.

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
- [electron-builder macOS targets](https://www.electron.build/mac/)
- [Electron fuses](https://www.electronjs.org/docs/latest/tutorial/fuses)
- [Zod requirements](https://zod.dev/)
- [React reducer and context guidance](https://react.dev/learn/scaling-up-with-reducer-and-context)
- [Vitest release support policy](https://main.vitest.dev/releases)
- [Electron automated-testing options](https://www.electronjs.org/docs/latest/tutorial/automated-testing)
- [Playwright Electron API and limitations](https://playwright.dev/docs/api/class-electron)
- [Playwright system requirements](https://playwright.dev/docs/intro)

## Pending decisions in this record

NEE-34 reviews the complete matrix, rejected alternatives, and boundary before
NEE-30 is closed.
