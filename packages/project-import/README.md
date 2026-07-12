# Project import

`@writers-block/project-import` is a main-process-only scanner for selecting
external Markdown and plain-text sources before a Writing Project import. It
does not create artifacts, mutate source files, access SQLite, or cross the
preload boundary.

`scanProjectImport()` recursively scans one absolute directory with fixed depth,
entry, file, per-file byte, and total-byte limits. It uses `lstat` and
`O_NOFOLLOW`, accepts only stable single-link regular files, decodes UTF-8 in
fatal mode, and orders every candidate and issue deterministically.

Supported candidates are classified as `markdown` (`.md`) or `plain-text`
(`.txt`) and receive a writer-correctable artifact-type suggestion for
manuscript, outline, character, world, research, or other notes. Conservative
path/name and opening-heading signals produce `confident`; ambiguous or absent
signals fall back deterministically with `uncertain`. Empty, malformed,
symlinked, oversized, inaccessible, and unsupported inputs are excluded and
represented by fixed issue codes. Content duplicates and portable-path
collisions remain in the candidate list for explicit review and use distinct
issue codes with safe source-relative member paths. Other issues contain safe
basenames only—never prose, absolute paths, stacks, or raw I/O errors. Successful
candidates retain bounded content for main-process import orchestration; callers
must not log it or expose it to renderer telemetry. Limit overrides may only
tighten the fixed hard limits; they can never expand or disable them.

```ts
import { scanProjectImport } from '@writers-block/project-import';

const result = scanProjectImport('/absolute/path/to/import');
```

The scan is read-only. A non-empty issue set should be resolved explicitly;
callers must not infer a preferred duplicate or silently import rejected files.

## Confirmation

`createProjectImportConfirmationRuntime()` validates exactly one correction per
candidate, contiguous included order, unique portable Markdown targets, bounded
titles/types, and a destination outside the source tree. Preparation rescans the
source and freezes one main-only plan containing the chosen UUIDv7 IDs, content,
hashes, and source-relative provenance. Retrying that same plan reuses its IDs;
none of its content or hashes may cross preload or telemetry.

Execution rescans the source, creates a unique mode-`0700` sibling staging
directory, writes artifacts sequentially through the public project-store API,
successfully closes SQLite, and rescans once more. Only then is the complete
closed directory renamed into a previously absent final location. Cancellation
is checked before staging, between writes, and immediately before publication.
Before rename it removes only unchanged owned staging; after rename it returns
success and never deletes the complete final project. Plain text is copied
verbatim to the selected `.md` target and records import provenance with only
the safe source-relative path and content hash.

Node does not expose a portable no-replace directory rename. The macOS-first MVP
checks destination absence and parent/staging identity immediately before the
atomic rename, and competing non-empty destinations fail without modification.
An external process that creates an empty destination in the final syscall race
window remains a documented standard-library limitation; strict exclusion would
require a reviewed native `renamex_np(RENAME_EXCL)` capability. No backup is
created as part of import.
