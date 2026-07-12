# Writing Project store

`@writers-block/writing-project-store` is the main-process-only persistence
boundary for portable WritersBlock project folders. Current accepted artifacts
are UTF-8 Markdown; built-in SQLite stores stable identity, immutable version
history, indexes, decisions, and recovery metadata.

The public surface contains strict `writersblock.json` contracts, safe
project-relative artifact paths, create/open/close lifecycle functions, and
validated read repositories. The checked migration runner and injectable
Node/SQLite ports remain behind the main-only runtime; tests may access the
explicit `@writers-block/writing-project-store/testing` subpath. Artifact write
commands land in the next NEE-65 child after their recovery protocol is
implemented.

The authoritative initial schema is
`src/schema/initial-schema.ts`. Regenerate the statically bundled migration with:

```bash
pnpm --filter @writers-block/writing-project-store generate:migrations
```

Never edit `src/migrations/generated.ts` directly. Package build and test gates
run the generator in check mode and fail on drift.

SQLite and filesystem capabilities must remain inside this package and the
Electron main process. Do not import it from preload or renderer code, and do
not expose SQL, database handles, raw local paths, or migration contents through
its normal public API.
