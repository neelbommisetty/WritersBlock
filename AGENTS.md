# WritersBlock Agent Guidelines

## Product scope

- WritersBlock is a local-first, revision-first desktop workspace for long-form writers.
- The current product surface is the Electron application in `apps/desktop/`; do not recreate the archived web/story-spark architecture.
- Use TypeScript for runtime code. Node.js 22 is the development and tooling baseline; packaged Electron uses its own reviewed embedded Node runtime.
- Start product decisions with `docs/revision-first-mvp-contract.md` and `docs/north-star-vision.md`. Treat checked-in behavior and accepted architecture records as authoritative over legacy assumptions.

## Checked-in architecture and ownership

- `apps/desktop/src/main/` owns Electron lifecycle, windows, protocols, sessions, privileged Node capabilities, IPC handlers, operational instrumentation, and application-service composition.
- `apps/desktop/src/preload/` is the narrow sandbox-compatible bridge. It must remain a single bundled CommonJS preload and expose only frozen, typed, allowlisted methods or event subscriptions.
- `apps/desktop/src/renderer/` is an unprivileged React browser application. It owns presentation and ephemeral reducer/context state, never canonical project state or privileged I/O. Its product spaces are Project, Work, and Collaboration; keep unavailable functionality honest instead of inventing projects, chapters, collaborators, or AI output. Renderer presentation uses the reviewed Tailwind 4 Vite integration and checked-in shadcn/Radix primitives; keep that layer browser-only and free of project authority.
- `apps/desktop/src/contracts/` contains app-specific strict Zod IPC DTOs shared by the three Electron contexts. Keep these contracts browser-safe.
- `libs/writing-project-domain/` owns provider-, storage-, UI-, Electron-, and filesystem-independent durable Writing Project contracts and invariants.
- `libs/writing-project-store/` owns the main-only create/open/close lifecycle, filesystem and built-in `node:sqlite` adapters, validated repositories, and durable write coordination. Keep production capabilities behind domain-oriented methods; only the explicit `/testing` subpath may expose injectable port types. Never expose SQL, database handles, or local paths to the domain package, preload, or renderer.
- Main-only agent tools bind to one active project session and may compose bounded store repositories into validated artifact identities, exact version/range reads, and cited search snippets. Keep this capability out of preload and renderer IPC; provider runtimes receive the narrow facade rather than a store, database, or filesystem handle.
- The main-only model registry uses AI SDK Core's `LanguageModel` seam with one lazy direct `@ai-sdk/openai` Responses entry for `gpt-5.4-mini`. Keep `OPENAI_API_KEY` main-only, use `store: false`, keep AI SDK telemetry disabled, and add future providers as reviewed adapters and registry entries rather than rewriting the runtime.
- Collaboration uses only the named `agent:run`, `agent:cancel`, and `proposal:decide` invoke capabilities. Main owns the single active run and its `AbortController`; proposal decisions derive artifact, version, content, and decision authority from the active store. The renderer receives bounded answer or proposal text plus artifact-title/version/range citations, never provider configuration, usage, tool payloads, source hashes, credentials, or generic IPC authority.
- Collaboration exposes exactly three fixed modes: Ask, Review, and Revise. Main owns their instructions, AI SDK structured-output schemas, deterministic visible formatting, and durable workflow references. Ask separates confirmed facts, likely interpretation, and uncertainty; Review contains one to five prioritized findings with rationale, material uncertainty, and a concrete next action; Revise creates exactly one immutable proposal for one non-empty saved current-version range. Do not turn these modes into renderer-authored prompts or a generalized workflow framework.
- Work version history uses only the named `workspace:list-artifact-versions` and `workspace:restore-artifact-version` capabilities. The renderer receives bounded metadata summaries and may request restoration of one earlier version against an exact expected current version; main/store derive content, hashes, IDs, time, provenance, and the writer decision.
- Put reusable low-level domain or platform-neutral logic in `libs/`. Reserve `packages/` for concrete user-facing modules such as an API or CLI when one is actually introduced.
- Reference internal workspaces with `workspace:*`. Do not duplicate domain, rendering, validation, or persistence logic across apps.
- The accepted stack and dependency rationale live in `docs/architecture/desktop-library-stack.md`; exact versions live in `config/desktop-toolchain-baseline.json`.

## Electron security and data flow

- Preserve the flow `renderer -> typed preload bridge -> validated main IPC handler -> application service`. Do not bypass a layer.
- Native project onboarding uses window-scoped, purpose-bound, one-shot directory grants. Import sources and destinations are distinct capabilities; an import destination is an existing parent plus a separately validated new directory name so the final project path is absent before atomic publication.
- Import previews keep source paths, content, hashes, scanner results, and opaque-item mappings in main memory only. The renderer may receive safe basenames, proposed portable Markdown targets, bounded issue codes/counts, and correction IDs.
- Project artifact inventory and reads remain named, validated main-owned capabilities. The renderer may receive a content-free bounded active-artifact index and one selected snapshot containing stable project/artifact/version IDs, type, title, Markdown content, availability, and review state; it never receives paths, hashes, provenance, store handles, or SQL. Draft text, selected artifact ID, filters, and UTF-16 selection ranges remain ephemeral until an explicit store command accepts a new immutable version.
- Artifact version history projects at most 1,000 newest renderer-safe summaries containing only version ID, ordinal, timestamp, current marker, and a fixed source discriminator/source ordinal. It never exposes historical content, content hashes, import paths, proposal or decision IDs, rejection reasons, or raw origin records. Restore requests never carry content or result authority.
- Renderer code and renderer-safe contracts must not import Node, Electron, filesystem, process, main, or preload modules. Do not add ambient Node/Electron types to the renderer TypeScript project.
- Never expose `ipcRenderer`, a generic `send`/`invoke` API, raw Electron events, or arbitrary channels to the renderer.
- Validate the sender before parsing a privileged request. Validate requests again in main, and validate responses and events at the receiving boundary.
- Keep context isolation, renderer sandboxing, no Node integration, no webviews, the dedicated in-memory renderer session, restrictive CSP, trusted custom production protocol, and default-deny navigation/window/permission/download policies.
- Do not weaken production security to make tests work. Playwright runs only against the explicitly instrumented package profile; the hardened profile keeps CLI inspection disabled.
- Cross-process errors are bounded serializable DTOs. UI recovery copy stays generic; never render or log raw errors, stacks, local paths, prompts, provider payloads, credentials, or manuscript content.
- Native dialogs, filesystem access, persistence, provider SDKs, and other privileged integrations belong behind injectable main-process application-service adapters.

## Domain and persistence rules

- Durable Writing Project records use the schemas, branded IDs, transitions, hashes, provenance, and aggregate invariants exported by `@writers-block/writing-project-domain`.
- Validate serialized data at process and persistence boundaries. Preserve forward-compatible unknown fields only where the durable domain schemas intentionally allow them; privileged IPC schemas remain strict.
- Manuscript changes become canonical only through explicit writer decisions and immutable artifact versions. Generated conversation, proposal, review, and tool output remain evidence until accepted.
- React reducer/context state is ephemeral. Persisted project state must remain authoritative outside the renderer.
- Current accepted artifact prose is canonical UTF-8 Markdown. SQLite is canonical for stable identity, immutable version history, decisions, indexes, reconciliation, and recovery metadata; use verified SQLite snapshots so history does not depend on one database file.
- Use the fixed connection and backup profile in `docs/architecture/persistence-stack.md`. Keep extension loading disabled, bind runtime values, and do not add an ORM or native SQLite addon without a new architecture review.
- `libs/writing-project-store/src/schema/initial-schema.ts` is the authoritative ordered SQLite schema. Regenerate its statically bundled migration with the package script; never hand-edit `src/migrations/generated.ts` or discover loose migration files at runtime.
- Artifact mutations use the store's serialized command APIs and durable intent sequence: validate -> stage/fsync -> intent commit -> atomic rename/directory fsync -> promoted state -> immutable version/current pointer/FTS finalize. Never write canonical Markdown or advance a current-version pointer outside that coordinator.
- On open, replay only the store-owned single write intent whose complete artifact/version JSON, IDs, paths, and file hashes validate against the prior graph. Preserve contradictory evidence and return a bounded recovery error; do not guess, import unrelated external edits, or perform backup/corruption recovery in intent replay.
- Backup restore is a separate forward-only store operation: copy and fully verify the selected snapshot, durably publish immutable recovery phase markers, quarantine the closed primary/WAL/SHM family with bounded content evidence, install and reverify the replacement, then publish a completion record before marker cleanup. Never overwrite or delete backup, quarantine, abandoned staging, contradictory evidence, or project Markdown.
- Resume any durable restore marker before the normal primary probe. Recovery filesystem moves must use no-follow, identity-bound, no-replace operations that recognize the two-link crash intermediate; recovery marker publication is immutable and marker cleanup remains resumable through the deterministic completion record.
- Without a marker, automatic restore is permitted only for a literally missing primary or a positive SQLite corruption classification and one uniquely newest compatible verified backup. Never restore locked, newer, logical-invalid, I/O-unavailable, wrong-identity, or tied evidence. After intent recovery and reconciliation, run a nonfatal bounded PASSIVE startup checkpoint; at an idle close boundary, require a successful TRUNCATE checkpoint before closing.
- After intent recovery, reconcile external Markdown only from a bounded no-follow scan. Apply an issue-free stable plan in one SQLite transaction without writing project files; ambiguous, unsafe, or changing evidence must remain readable, block mutations, and require filesystem resolution plus reopen.
- Project search accepts bounded plain text, treats it as literal Unicode terms, searches only active current artifacts through the store-owned FTS repository, and returns artifact/version identifiers. Main-only callers must revalidate and materialize any prose through the project-bound read-tool facade.
- Successful MVP model calls persist one new conversation, writer instruction, terminal succeeded run, and assistant message in one store transaction. Failed or cancelled calls do not write partial agent history; durable in-flight run lifecycle, multi-turn updates, tool activities, and usage history remain deferred.
- Persist the exact validated citations returned to Collaboration on the successful assistant message. Renderer Collaboration state is ephemeral and may retain only the last completed result across space switches; loading durable multi-conversation history remains deferred.
- An answered Ask, successful Review, or Revise proposal requires at least one exact collected project citation. Only an explicit Ask clarification result may complete without a citation. All modes retain only the existing read-only project tools. Revise may persist proposal evidence but cannot mutate an artifact directly; only a later explicit `proposal:decide` acceptance may publish its whole replacement through the serialized store coordinator. Provider, tool, cancellation, no-op, stale-base, or persistence failure creates no proposal or partial history.
- Initial Revise success persists one `proposed` domain proposal, one exact hunk, and its succeeded exchange in one SQLite transaction. Main re-reads the selected text from the current base, constructs IDs, hashes, provenance, and fingerprint, and rechecks currentness at commit. Artifact saves, recovery finalization, and external reconciliation durably transition older-base open proposals to `stale` without changing their immutable proposal content.
- A current unevaluated MVP `proposed` proposal may be accepted by an explicit writer decision without fabricating an Evaluation; a future evaluated `ready` proposal requires its exact passing Evaluation. Acceptance extends the artifact write intent so Markdown, immutable version, current pointer, FTS, accepted proposal, and committed decision recover together. Rejection records one committed decision and terminal proposal in SQLite without changing Markdown or version history. Stale and duplicate decisions are blocked.
- Restoring one earlier same-artifact ancestor creates a new immutable `restore` version whose parent is the exact expected current version and whose content/hash equal the selected source. Schema v7 stores the committed `restore-version` writer decision, and the same durable intent recovers Markdown, version, pointer, FTS, decision, and stale-proposal transitions together. Arbitrary history restore is not the deferred one-step `undo-version` operation.
- When common behavior is already provided by a well-supported reviewed package, depend on it rather than adding a bespoke helper. Any new cross-cutting runtime, storage, state, IPC, analytics, provider, native, build, or test dependency requires an architecture review first.

## Toolchain and workspace workflow

- Use Node `22.23.1` and pnpm `10.34.5`; repository engines permit compatible Node 22 versions no older than 22.16.0.
- Use pnpm workspaces and Turborepo from the repository root. Keep pnpm's isolated linker; do not switch the repository to a hoisted layout for one tool.
- After dependency installation, run the full root build before working only inside a subpackage so dependent artifacts and Turbo state are valid.
- Required root setup and quality commands are:

  ```bash
  pnpm install --frozen-lockfile
  pnpm verify:toolchain
  pnpm build
  pnpm test
  pnpm lint
  pnpm typecheck
  pnpm format:check
  ```

- Useful desktop-only commands are:

  ```bash
  pnpm --filter @writers-block/desktop dev
  pnpm --filter @writers-block/desktop build
  pnpm --filter @writers-block/desktop test
  pnpm --filter @writers-block/desktop package:instrumented
  pnpm --filter @writers-block/desktop package:release
  pnpm test:smoke
  pnpm --filter @writers-block/desktop verify:release
  pnpm --filter @writers-block/writing-project-store generate:migrations
  ```

- Use Vitest for fast contract, reducer, security-policy, and component tests. Mock the application-service boundary rather than pretending Electron security behavior is a unit test.
- Use the packaged Playwright smoke only for cross-process behavior that requires real Electron. Use the native hardened-release verifier for final ASAR, fuse, startup-ready, and shutdown checks.
- Keep ESLint and Prettier passing. Vite transpilation is not typechecking; all four desktop TypeScript projects must pass.
- Record every package or library change with a changeset scoped to the affected workspace, in the same commit as the code. Documentation-only repository guidance does not need a package changeset.
- Remove generated `dist/`, `release/`, coverage, trace, screenshot, Turbo, and TypeScript build-cache artifacts before handoff unless the task explicitly requires retaining an ignored diagnostic artifact.

## Operational events and privacy

- Every instrumented feature emits explicit success and failure events with `route`, `method`, `durationMs`, outcome, and only relevant allowlisted identifiers or safe error codes.
- Use the validated main-process operational event schemas and sink. Do not add generic metadata/property bags, free-form log messages, raw `Error` parameters, or renderer-controlled telemetry channels.
- Manuscripts, prompts, instructions, model output, tool payloads, provider details, credentials, and local paths never enter logs, analytics, crash reports, or error telemetry.
- AI SDK telemetry remains disabled and provider requests must not opt into remote response storage; operational events continue to use only WritersBlock's sanitized event union.
- PostHog transport remains owned by the dedicated telemetry foundation work. When it lands, reuse its approved provider helpers and map the already-sanitized event union; feature code must not instantiate third-party analytics clients directly.
- Document new event families or naming conventions so downstream dashboards remain coherent.
- Desktop onboarding event families are `desktop.directory.selection.*`, `desktop.import.preview.*`, `desktop.import.confirm.*`, and `desktop.import.cancel.*`; their fixed routes are the matching allowlisted onboarding IPC channels.
- Artifact inventory, reads, and explicit saves emit `desktop.artifact.list.*`, `desktop.artifact.read.*`, and `desktop.artifact.save.*` on the fixed `workspace:list-artifacts`, `workspace:read-artifact`, and `workspace:save-artifact` routes. Emit only bounded count/state/status or error code; never log content, selection, identity, type, title, or paths.
- Main-only model runs emit `desktop.agent.run.succeeded`, `desktop.agent.run.failed`, or `desktop.agent.run.cancelled` on the fixed `agent:run` route. Emit only duration, outcome, and a fixed error code; never emit provider/model names, usage, instructions, source manifests, tool input/output, message content, credentials, or paths.
- Whole-proposal decisions emit `desktop.proposal.decision.succeeded` or `desktop.proposal.decision.failed` on the fixed `proposal:decide` route. Emit only duration, outcome, action, and a fixed error code; never emit proposal content, rationale, uncertainty, citations, identities, decision reasons, or paths.
- Artifact history listing and restore emit `desktop.artifact.history.list.*` and `desktop.artifact.version.restore.*` on their fixed workspace routes. Emit only duration, outcome, bounded count/truncation/status, or a fixed error code; never emit artifact/version identities, source details, content, hashes, paths, decision data, or proposal data.

## Packaging and release boundaries

- `electron-builder.base.json` defines the common unsigned macOS-first ASAR package. Instrumented and hardened overrides live beside it.
- Instrumented and hardened artifacts use the same compiled application code and reviewed fuses. Main-process CLI inspection is the sole Playwright-specific fuse difference.
- Current artifacts are local MVP verification builds only. Do not add signing credentials, hardened-runtime distribution claims, notarization, publishing, auto-update, update metadata, or release providers without an explicit deployment ticket and architecture update.
- No GitHub Actions workflows are currently permitted. Keep verification local until a CI ticket explicitly authorizes and designs CI.

## Documentation and architecture maintenance

- Update `README.md` whenever scripts, directories, setup steps, packaging commands, or contributor workflows change.
- Update the relevant architecture record and machine-readable toolchain baseline when dependency responsibility, compatibility, licensing, or security impact changes.
- **Whenever an architecture-level change lands, update `AGENTS.md` in the same change.** This includes:
  - adding, removing, or materially changing an app, package, library boundary, or ownership;
  - changing main/preload/renderer security, IPC, persistence, or data flow;
  - changing runtime, build, test, packaging, deployment, or workspace-toolchain architecture; or
  - introducing or replacing a cross-cutting platform dependency.
- Keep this file descriptive of reviewed, checked-in behavior. Do not document speculative future architecture as if it already exists.
