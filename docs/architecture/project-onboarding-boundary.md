# Project onboarding boundary

- Status: Accepted foundation for NEE-10 through NEE-13
- Decision owner: NEE-85
- Last verified: 2026-07-12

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

## Project artifact workspace boundary

NEE-12 extends the session with one read-only artifact snapshot; NEE-13 adds a
content-free active-artifact inventory and exact-ID selection for every existing
Markdown artifact type. The named `workspace:list-artifacts` bridge carries only
stable artifact identity, bounded type/title, availability, and project review
state. `workspace:read-artifact` additionally returns the current version and
bounded Markdown body for one validated artifact in the active project. Paths,
hashes, provenance, database details, unknown durable fields, and store handles
remain private to main.

The Work renderer uses a dependency-free raw Markdown adapter. Parsing and
serialization are currently an exact identity boundary, and selection is a
half-open UTF-16 code-unit range so browser textarea offsets remain stable.
Draft text and selection live only in the renderer reducer; this slice does not
write canonical Markdown or advance a version pointer. Missing-file and
needs-review projects remain readable with honest warnings, while oversized
content receives a bounded unavailable state. Selection is ephemeral, stable by
artifact ID, and cannot silently replace a dirty or saving draft. Inventory and
read operations emit only `desktop.artifact.list.*` and `desktop.artifact.read.*`,
duration, outcome, fixed route/method, bounded count/state, or error code—never
artifact identity, type, title, or prose.

NEE-11 adds an explicit save command using the selected project, artifact, and
expected base-version IDs plus bounded Markdown content. Main rechecks project,
artifact, version, file availability, and reconciliation state, then creates the
new writer-edit version, timestamp, hash, and updated artifact record. Only the
store's serialized `commitArtifactVersion` coordinator may publish the Markdown
and advance the current-version pointer. A no-op save creates no duplicate
history; stale, ambiguous, missing, and recovery-required states return bounded
reopen guidance.

The renderer owns only dirty/saving/saved/failed presentation state. Saves are
explicit in this MVP; autosave and unsaved-draft recovery remain deferred. A
window close that arrives during the main-owned commit waits for success before
retrying close, and stays open on failure so the bounded error can be shown.
Save instrumentation uses `desktop.artifact.save.*` with no content, paths,
selection, type, title, or artifact identity.
