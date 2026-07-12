# Writing Project store

`@writers-block/writing-project-store` is the main-process-only persistence
boundary for portable WritersBlock project folders. Current accepted artifacts
are UTF-8 Markdown; built-in SQLite stores stable identity, immutable version
history, file availability, indexes, and recovery metadata.

The public surface contains strict `writersblock.json` contracts, safe
project-relative artifact paths, create/open/close lifecycle functions,
validated read repositories, and serialized artifact create/version-commit
commands. Writes fsync staged Markdown, commit a complete durable intent,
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
store errors so later recovery policy can act only on recognized corruption.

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

Schema migrations are append-only. Schema v2 adds the monotonic store revision;
opening a verified schema-v1 project applies that migration and atomically
publishes the current manifest before write recovery or file reconciliation.

SQLite and filesystem capabilities must remain inside this package and the
Electron main process. Do not import it from preload or renderer code, and do
not expose SQL, database handles, raw local paths, or migration contents through
its normal public API.
