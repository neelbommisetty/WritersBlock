# Writing Project store

`@writers-block/writing-project-store` is the main-process-only persistence
boundary for portable WritersBlock project folders. Current accepted artifacts
are UTF-8 Markdown; built-in SQLite stores stable identity, immutable version
history, file availability, indexes, and recovery metadata.

The public surface contains strict `writersblock.json` contracts, safe
project-relative artifact paths, create/open/close lifecycle functions,
validated read repositories, and serialized artifact create/version-commit
commands. `recordAgentExchange()` atomically appends one new conversation,
writer instruction, succeeded run, assistant response, and optionally one
initial immutable revision proposal after a successful MVP provider call;
failed, cancelled, invalid, or stale-base calls do not create partial history.
Later artifact-version finalization and external reconciliation durably mark
open proposals stale in the same SQLite transaction that advances the current
version, while acceptance must still recheck the base at write time.
`acceptRevisionProposal()` uses the same durable Markdown write intent and
recovery path to publish one result version, current pointer, FTS update,
accepted proposal, and committed writer decision together.
`rejectRevisionProposal()` records one committed decision and terminal proposal
state in SQLite without changing Markdown or creating a version. Repeated,
stale, or conflicting decisions fail closed.
The `artifactSearch` repository accepts only bounded plain-text terms
and returns active artifact/current-version identities in deterministic FTS5
rank order; SQL, raw MATCH grammar, prose, paths, and database handles remain
private. Writes fsync staged Markdown, commit a complete durable intent,
atomically promote the file, then finalize immutable history, the current
pointer, and FTS in SQLite. The checked migration runner and injectable
Node/SQLite ports remain behind the main-only runtime; tests may access the
explicit `@writers-block/writing-project-store/testing` subpath. Interrupted
intents are replayed or rolled back on reopen only when validated database and
filesystem hashes prove a complete outcome; contradictory evidence fails closed
for explicit recovery.

Every logical artifact write or reconciliation transaction advances one
monotonic `storeRevision`; no-op opens and recovery retries do not. Opening an
existing project first uses a true read-only, `query_only` SQLite connection to
verify application/schema identity, migration checksums, integrity, foreign
keys, records, content hashes, file states, FTS, and any bounded write intent.
The writable connection repeats that verification before enabling WAL with
FULL synchronization and a 1,000-page automatic checkpoint. Startup reports
locked, corrupt, newer-version, invalid, and I/O failures as distinct bounded
store errors. Startup resumes a durable recovery marker first; otherwise it
restores automatically only for a missing or positively corrupt primary and one
uniquely newest compatible verified backup. The returned store exposes a
bounded `normal` or `restored` startup status without paths or checksums.
Locked, newer, logical-invalid, wrong-identity, unavailable, and tied evidence
is never replaced.

`createBackup()` is serialized with project writes and produces a local SQLite
snapshot without touching project Markdown. It checkpoints committed WAL work,
runs bound `VACUUM INTO`, fsyncs and hashes the temporary regular file through a
no-follow descriptor, validates the snapshot on an independent read-only
connection, and publishes it without replacing an existing path. Final names
contain only an opaque 128-bit ID and the snapshot SHA-256. The public result
omits paths and checksums. Promoted snapshots are independently discoverable if
inventory commit is interrupted; verified inventory does not advance
`storeRevision`. Retention keeps the newest three within a 512 MiB target while
always preserving the newest verified snapshot. A store-owned monotonic backup
sequence determines creation order even if the wall clock moves backward;
discovered orphans sort conservatively behind normally completed snapshots.
Snapshot creation rejects files above the shared 1 GiB recovery limit before
promotion, so every successfully created backup remains eligible for bounded
candidate verification.

Recovery discovery is a separate read-only operation that depends only on the
parsed project manifest and strict files in the backup directory, never on the
primary database or its inventory. It bounds directory entries, candidate
count, individual size, and total hashing work; verifies the checksum-bearing
name, no-follow file identity, SQLite integrity, exact project and migrations,
graph, hashes, FTS, file states, inventory, and zero write intents; then hashes
the unchanged inode again. Automatic selection succeeds only for one compatible
candidate at the highest `storeRevision`. A highest-revision tie, any newer
candidate, or any unavailable candidate fails closed without using filenames,
timestamps, checksums, or filesystem order as a tiebreaker. Public summaries
contain only opaque ID, schema version, store revision, and byte size.

Verified recovery is a forward-only, resumable operation. It copies the private
candidate through no-follow descriptors into a mode-`0600` staging file,
fsyncs and fully revalidates that copy, and then durably publishes strict,
bounded immutable phase markers containing only opaque IDs and fixed recovery
metadata. The
closed primary SQLite family (`project.sqlite3`, WAL, and SHM) is moved into a
unique mode-`0700` retained quarantine before the staged database is atomically
installed and verified again. Every retry derives owned paths from the marker's
validated IDs and resumes from filesystem identity evidence. Contradictory,
symlinked, hardlinked, malformed, missing, or changed evidence fails closed.
An immutable completion record makes marker cleanup resumable. Only recovery
markers are removed; backups, quarantine, abandoned staging,
and project Markdown are never deleted or rewritten by recovery.

After intent recovery and Markdown reconciliation, a successful open performs a
bounded PASSIVE WAL checkpoint inspection; busy/partial progress is nonfatal.
An idle `close()` requires a non-busy TRUNCATE checkpoint before closing and
leaves the store open for retry when truncation is busy. Backup creation keeps
its separate FULL checkpoint policy.

The store also exposes bounded reconciliation result contracts and a read-only
artifact-file availability repository. Availability is store-owned metadata
(`present` or `missing`) and does not change the provider-independent Artifact
domain record. Its main-only scanner recursively inventories Markdown with
no-follow regular-file reads, strict UTF-8, portable-path checks, deterministic
ordering, and fixed depth/count/byte limits. The Node adapter fails closed if the
platform cannot provide `O_NOFOLLOW`; directory identity is revalidated around
bounded enumeration, while the operating system remains responsible for
protecting against adversarial path swaps between individual filesystem calls.

On open, the store recovers durable app writes, scans and rechecks a stable
issue-free plan before and inside one SQLite transaction, and imports external
edits, safe moves, additions, and availability transitions. It never rewrites
project files during reconciliation. Unsafe, ambiguous, or changing evidence
returns a readable `needs-review` store and blocks mutations until the files are
resolved and the project is reopened.

The authoritative initial schema is
`src/schema/initial-schema.ts`. Regenerate the statically bundled migration with:

```bash
pnpm --filter @writers-block/writing-project-store generate:migrations
```

Never edit `src/migrations/generated.ts` directly. Package build and test gates
run the generator in check mode and fail on drift.

Schema migrations are append-only. Schema v2 adds the monotonic store revision,
and schema v3 replaces the previously unused backup placeholder with strict
verified inventory. Schema v4 adds normalized conversation, message, and agent
run history for successful exchanges. Schema v5 adds immutable revision
proposals, and schema v6 adds committed whole-proposal decisions plus their
recoverable acceptance intent payload. Schema v7 broadens committed decisions
to exact artifact-version restores and adds their own validated write-intent
payload. Opening any verified schema-v1 through
schema-v6 project applies the pending migrations and atomically publishes the
current manifest before write recovery or file reconciliation.

`restoreArtifactVersion()` accepts one artifact, one earlier ancestor, the
expected current version, fresh decision/result IDs, and a timestamp. The store
copies the immutable source content into a new child of the actual current
version and derives its hash, `restore` origin, and committed writer decision.
The version, current pointer, FTS entry, decision, stale proposal transitions,
and store revision use the same recoverable artifact write intent. Restoring the
current version, a version from another artifact, a non-ancestor, or a stale
expected current version fails without writing.

SQLite and filesystem capabilities must remain inside this package and the
Electron main process. Do not import it from preload or renderer code, and do
not expose SQL, database handles, raw local paths, or migration contents through
its normal public API.

## Project folder portability

A complete project folder has this shape:

```text
My Novel/
├── writersblock.json
├── chapters/
│   └── opening.md
└── .writersblock/
    ├── project.sqlite3
    ├── backups/
    ├── staging/
    └── recovery/       # only when restore evidence exists
```

Markdown files are the portable, writer-visible current prose. The manifest and
hidden `.writersblock/` directory carry stable IDs, immutable version history,
search data, file availability, and any unfinished recovery evidence. Only
strict UTF-8 `.md` files are reconciled automatically. Plain-text files require
an explicit import, while symlinks, unsafe paths, invalid UTF-8, and files that
exceed the scanner bounds are rejected or returned for review.

To move or copy a project safely:

1. Close the project in WritersBlock so SQLite can finish its close checkpoint.
2. Copy the entire project directory, including `writersblock.json` and the
   hidden `.writersblock/` directory. Do not copy only the Markdown files when
   version history must travel with them.
3. Open the copied directory normally. WritersBlock validates and migrates the
   store before importing safe external Markdown edits, moves, additions, or
   missing-file state.

Do not copy a project while it is open: a live SQLite store may have required
WAL state beside `project.sqlite3`. Local backup snapshots and retained recovery
evidence may travel with a whole-folder copy, but backup automation and cloud
sync are not MVP portability requirements.

The deterministic recipe in `tests/fixtures/portable-project.json` drives the
public create/write/close/copy/reopen test in `tests/portability.test.ts`.
Historical migration, interrupted-write, and corrupt-primary states remain
purpose-built integration scenarios because those on-disk states cannot be
created through the public API:

| Scenario                                    | Fixture verification                                 |
| ------------------------------------------- | ---------------------------------------------------- |
| Current store and whole-folder copy         | `portability.test.ts`                                |
| Schema-v1 migration                         | `lifecycle.test.ts`                                  |
| External edit, rename, and missing Markdown | `portability.test.ts`, `reconciliation-open.test.ts` |
| Interrupted write                           | `recovery.test.ts`                                   |
| Corrupt or missing primary                  | `startup-recovery.test.ts`                           |

Run the package fixture coverage with
`pnpm --filter @writers-block/writing-project-store test`. The root
`pnpm verify:toolchain` gate separately proves that the pinned Node and Electron
runtimes can exchange SQLite/WAL/FTS data. The root build compiles the package,
while package and root tests exercise its public entrypoint on real files.
Store-in-ASAR verification becomes required when the desktop main process first
integrates project opening; the current desktop does not yet bundle this store.
