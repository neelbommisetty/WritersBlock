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

The checked initial schema covers only the project, artifacts, immutable
versions, per-artifact file availability, one serialized write intent,
current-artifact FTS, and backup inventory needed by NEE-65 through NEE-67.
Later features add their own tables instead of prematurely normalizing every
durable domain record.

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
remain separate NEE-67 work.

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
