# @writers-block/logger

`@writers-block/logger` centralises workspace logging concerns behind a small wrapper on top of the Node.js console APIs. The helper exposes structured log methods (`trace`, `debug`, `info`, `warn`, `error`, `fatal`) that respect a shared debug toggle and runtime-configurable log level. Consumers can opt into verbose diagnostics for troubleshooting while keeping production output quiet by default.

## Why not add a third-party logger?

We evaluated popular Node.js logging packages (e.g. Pino, Winston) but kept the bespoke wrapper for now because:

- **Operational simplicity** – the workspace already depends on the platform console. A minimal adapter avoids introducing new transports, configuration files, or peer dependencies that every package must wire up.
- **Build footprint** – third-party loggers typically pull in JSON serializers and stream helpers that increase bundle size. The current needs focus on toggling verbosity rather than structured shipping or log shipping pipelines.
- **Type safety and flexibility** – the in-house wrapper still exposes strongly-typed helpers and allows swapping emitters later. The shared toggle, namespaces, and log levels can be re-routed to another backend without refactoring call sites.

If future requirements include log shipping, redaction, or asynchronous transports, the wrapper can redirect to a dedicated logging backend while keeping the existing API intact.

## Runtime configuration

- `LOG_LEVEL` – optional override for the initial log level. Accepts `TRACE`, `DEBUG`, `INFO`, `WARN`, `ERROR`, or `FATAL`. A legacy `WRITERSBLOCK_LOG_LEVEL` variable remains supported for backwards compatibility.

Verbose diagnostics can be toggled at runtime with `setDebugLoggingEnabled` or by calling `setLogLevel` directly. Any log level below `INFO` implicitly enables debug output.
