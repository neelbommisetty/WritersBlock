# Portable project persistence stack

- Status: Accepted for the revision-first MVP
- Decision owner: NEE-63
- Last verified: 2026-07-11

## Decision

WritersBlock projects use two coordinated local formats:

- UTF-8 Markdown is the writer-visible canonical form of each artifact's current
  accepted prose.
- SQLite stores stable identity, immutable artifact-version history, decisions,
  indexes, reconciliation state, and recovery metadata inside the project
  folder. Verified SQLite backup snapshots keep historical prose from depending
  on one database file.

The persistence adapter uses Node's built-in `node:sqlite` `DatabaseSync` API.
It is main-process-only and must sit behind the domain-oriented API of
`libs/writing-project-store/`; Electron, filesystem, SQLite, and SQL types must
not leak into `@writers-block/writing-project-domain` or the renderer. The store
depends on the domain workspace with `workspace:*`.

This is a portable project-folder design, not a global application database.
The strict root `writersblock.json` manifest points to the fixed
`.writersblock/project.sqlite3` store. Markdown, the hidden store database,
`.writersblock/staging/`, and `.writersblock/backups/` travel together.
Portability tests copy only closed whole-project folders. Copying a live store
is unsupported because committed WAL state may still be required beside the
primary database. The package README is the user-facing source of truth for the
layout, supported files, safe-copy procedure, and recovery expectations.

The checked initial schema covers the project, artifacts, immutable versions,
per-artifact file availability, one serialized write intent, current-artifact
FTS, and the original backup inventory needed by NEE-65 through NEE-67. The
append-only schema-v4 migration adds normalized conversations, messages, and
agent runs for the first AI revision loop without changing that initial
migration.

The MVP agent-history write is intentionally one bounded SQLite transaction
after provider success. It inserts a new conversation, the writer instruction,
one terminal succeeded run, and the assistant message with matching provenance,
then advances `storeRevision` once. Domain graph validation runs before the
transaction and read-only startup verification materializes and validates the
same records. Provider failure or cancellation makes no history write and never
changes project Markdown. Durable in-flight/failed run lifecycle, multi-turn
conversation updates, tool-activity rows, and usage or cost history remain
deferred.

Schema v5 adds normalized revision-proposal ownership and lookup columns while
retaining immutable hunks inside the validated proposal JSON. The successful
exchange command may insert exactly one initial proposal in the same transaction
as its conversation, instruction, succeeded run, and assistant message. A later
artifact version or reconciled external edit transitions still-actionable
proposals with an older base to `stale` in the current-version transaction;
stored status never replaces the acceptance-time current-base check.

Schema v6 persists committed whole-proposal writer decisions and adds a nullable
proposal-decision payload to the existing artifact write intent. Acceptance
therefore replays version, pointer, FTS, proposal, and decision finalization as
one recoverable operation; rejection remains a SQLite-only transaction and
cannot change Markdown or create an artifact version. The initial MVP may accept
one current unevaluated `proposed` proposal, while future `ready` proposals must
carry their exact passing persisted evaluation.

Schema v7 generalizes committed decisions to the existing domain's
artifact-version target and adds a separate validated restoration-decision
payload to artifact write intents. A restore copies one earlier same-artifact
ancestor into a new child of the expected current version; recovery publishes
the new version, pointer, FTS, committed decision, and stale-proposal transitions
together without rewriting prior acceptance or rejection history.

The main-only store owns project search. Its public `artifactSearch` repository
accepts bounded plain-text input, converts only literal Unicode terms into a
bound FTS5 query, optionally filters by artifact type, and returns active
artifact/current-version identifiers ordered by rank and stable artifact ID.
Callers never receive SQL, raw FTS grammar, database handles, paths, or indexed
content through this repository.

The authoritative ordered schema is TypeScript and a repository script emits a
checksummed, statically imported migration registry. Build and test gates compare
the generated file byte-for-byte, so runtime code never discovers loose SQL
files inside ASAR and generated migrations are never hand-edited.

## Runtime capability profile

The supported development runtime is Node 22.23.1 with SQLite 3.51.3; the
packaged Electron 43.1.0 runtime uses Node 24.18.0 with SQLite 3.53.1. The
repository engine floor is Node 22.16 because that is the first Node 22 patch
with the `DatabaseSync` timeout option used by the store.

`pnpm verify:toolchain` runs a cross-runtime file compatibility probe. Node 22
creates a WAL database, strict tables, an FTS5 index, a committed version, and a
rolled-back version. Electron opens the same file and appends another version,
then Node 22 reopens both the live database and backup and verifies their
contents and `quick_check` result. This proves the capabilities the design
depends on without adding a package or native binary.

The store's checked JSON recipe is a stable logical input rather than a frozen
SQLite binary. Public APIs materialize it with the current checked migrations,
copy the closed project folder, and reopen it before exercising external edit,
move, and missing-file reconciliation. Historical schema, interrupted-write,
and corrupt-primary states stay as deterministic purpose-built integration
scenarios so their setup remains reviewable and their assertions still pass
through normal startup. This avoids treating generated SQLite bytes as a source
format while retaining compatibility coverage for every supported state.

Connections must use these fixed safety defaults:

- extension loading disabled;
- double-quoted string literals disabled;
- foreign keys enabled;
- a bounded 5-second busy timeout;
- WAL journaling and `synchronous = FULL` for writable project stores;
- `trusted_schema = OFF`;
- prepared bindings for all runtime data; and
- `BEGIN IMMEDIATE` for bounded write transactions.

SQLite work is synchronous, so store calls must remain bounded and must never
run in preload or renderer code. If measured project workloads cause visible
main-process stalls, move the same adapter behind an Electron utility process or
worker boundary; do not introduce a second persistence implementation.

## Backup and recovery primitive

The baseline uses `VACUUM INTO` to produce a compact consistent snapshot at a
store-owned, prevalidated temporary path. The snapshot is opened read-only and
must pass `PRAGMA quick_check` before it is atomically promoted into the backup
set. This works across both supported Node runtimes. Node's `node:sqlite`
`backup()` API was rejected for the baseline because it was added after Node 22.

SQLite cannot make a filesystem rename and database transaction atomic. The
store therefore serializes writes through a durable intent protocol: stage and
sync the Markdown sibling file, record the complete next artifact/version
intent in SQLite, atomically rename and sync both directories, mark promotion,
then finalize the immutable version, current pointer, and FTS rows. An
interrupted durable intent blocks further writes until bounded reopen recovery
uses validated intent records and file hashes to finish the next state or retain
the prior state. Contradictory filesystem evidence is preserved and fails closed
instead of being guessed through. Backup selection and corrupt-primary recovery
remain separate from write-intent replay and external Markdown reconciliation.

### Verified snapshot recovery

Recovery is a forward-only main-process protocol over one independently
verified backup candidate. Before mutating the primary family, the store copies
the candidate through bounded no-follow descriptors into an exclusive
mode-`0600` staging file, fsyncs it, and repeats checksum, schema, migration,
project, integrity, graph, index, and zero-write-intent verification. The source
backup is never moved or modified. Once the staged copy is verified, recovery
can finish without the source backup.

The store publishes immutable `staged`, `quarantined`, and `promoted` marker
files under `.writersblock/recovery/`. Markers are strict, capped JSON containing
only opaque identifiers, fixed recovery metadata, bounded checksums, and owned
file evidence; all local paths are reconstructed from fixed names and validated
IDs. Phase publication uses an exclusive no-replace hard-link/unlink move and
recognizes the two-link crash intermediate. Phase files are never overwritten.

The closed `project.sqlite3`, WAL, and SHM family is captured with stable
no-follow identity plus a bounded checksum, then moved into a unique retained
mode-`0700` quarantine using the same resumable no-replace protocol. Missing,
unsafe, hardlinked, symlinked, changed, or contradictory entries fail closed.
The verified staging file is installed only after the complete original family
is durable in quarantine, then fsynced and fully verified again read-only.
Recovery never scans, writes, renames, or deletes project Markdown.

Normal startup checks for durable recovery markers before probing the primary
database and resumes the exact marked attempt from staged, quarantined, or
installed evidence. A deterministic completion record is published before
phase-marker cleanup, so cleanup itself is idempotent. Marker files are the only
recovery artifacts removed: the backup, quarantine, contradictory evidence, and
abandoned pre-marker staging directories remain preserved. Without a durable
marker, startup initiates recovery only for a literally missing primary or a
positive SQLite corruption classification and one uniquely newest compatible
verified backup. Locked, newer, logical-invalid, wrong-identity, tied, and
I/O-unavailable evidence is never replaced. Successful opens expose only a
bounded `normal` or `restored` status with the opaque backup ID and whether an
original primary was preserved.

After migration, durable intent recovery, and external reconciliation, every
successful open performs one bounded `PRAGMA wal_checkpoint(PASSIVE)`
inspection. Busy or partial PASSIVE progress is nonfatal and never reclassified
as corruption. At an idle close boundary the store runs
`PRAGMA wal_checkpoint(TRUNCATE)` and closes only after SQLite reports a
non-busy empty log. A busy/incomplete close checkpoint returns `store-locked`
and leaves the store open for retry. Startup and close checkpointing never
manually remove WAL or SHM; the backup path retains its separate FULL checkpoint
before `VACUUM INTO`.

External reconciliation is a separate SQLite-only import boundary after intent
recovery. The main process performs bounded no-follow scans with strict UTF-8,
portable path checks, deterministic ordering, and fixed depth/count/byte limits.
Exact portable paths win; same-content moves preserve artifact identity only
when the current hash is globally unique. An issue-free plan is rechecked before
and inside `BEGIN IMMEDIATE`, including exact artifact/version/file-state
baselines and filesystem evidence immediately before commit. Reconciliation may
add immutable writer-edit/import versions, update paths and availability, and
refresh FTS, but it never writes, renames, deletes, or reformats project files.
Ambiguous, unsafe, or changing evidence returns a readable mutation-blocked
review state instead of guessing.

## Alternatives rejected

- `better-sqlite3`, `sqlite3`, and other native addons add Electron ABI rebuild,
  packaging, and ASAR-unpack responsibilities without an MVP capability gain.
- Drizzle's `node:sqlite` integration is not on its stable driver line, and an
  ORM would add migration and abstraction surface before the durable schema is
  understood.
- Kysely would still require a separately selected SQLite dialect and would not
  own checked migration generation.
- Prisma is too large for a project-local embedded store and would add a query
  engine and generated-client lifecycle.
- A Markdown-only index cannot efficiently preserve stable identities,
  immutable versions, decisions, recovery intents, and FTS state.

The initial store should use small checked SQL migrations and prepared
statements behind domain-oriented methods. Revisit the no-ORM choice only after
real schema/query complexity demonstrates a concrete benefit.

## Sources

- [Node 22 SQLite API](https://nodejs.org/download/release/latest-v22.x/docs/api/sqlite.html)
- [Node 24 SQLite API](https://nodejs.org/download/release/latest-v24.x/docs/api/sqlite.html)
- [SQLite VACUUM INTO](https://www.sqlite.org/lang_vacuum.html#vacuuminto)
- [SQLite write-ahead logging](https://www.sqlite.org/wal.html)
