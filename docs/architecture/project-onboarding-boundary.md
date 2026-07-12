# Project onboarding boundary

- Status: Accepted foundation for NEE-10
- Decision owner: NEE-85
- Last verified: 2026-07-11

Project onboarding is an Electron main-process capability. The renderer may ask
the main process to show a native folder chooser, but it receives only an opaque,
session-scoped directory grant and a basename-safe display label. Renderer and
preload contracts never carry absolute paths, filesystem handles, SQLite values,
raw store errors, or free-form main-process error messages.

The main process owns exactly one active `WritingProjectStore` through the
project-session boundary. Activating a replacement validates its bounded project
summary, closes the prior store, and then transfers ownership. A rejected
candidate is closed; if that close fails, the session retains it privately for
the next cleanup retry. A prior store whose close checkpoint fails remains
active. Session close retries every owned store and is idempotent after success.

Project summaries expose only stable project fields, artifact count, startup
status, and reconciliation status. Onboarding failures expose a fixed code,
recovery action, and request ID; the renderer owns the corresponding human copy.
Import target paths reuse the domain's canonical portable Markdown-path schema.

Later NEE-10 children implement grant storage, non-destructive import planning,
confirmation, IPC, and UI against these contracts. SQLite and project-store APIs
remain absent from preload and renderer code.

NEE-86 adds the main-only lifecycle service. Creation requires a real empty
directory; opening maps store failures to fixed onboarding codes. A mode-`0600`,
strict JSON preference under Electron's user-data directory stores only the most
recent absolute project location. Startup attempts that project once, clears
invalid recent state, and otherwise continues to onboarding. Preference writes
are convenience-only: failure never makes an already-open project unusable.
Every create/open/recent terminal operation emits duration, fixed route/method,
bounded error code, and project ID when known—never a path or manuscript text.
