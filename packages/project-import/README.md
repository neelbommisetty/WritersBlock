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
