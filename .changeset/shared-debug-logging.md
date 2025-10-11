---
'@writers-block/logger': minor
'@writers-block/ai-core': patch
'@writers-block/ai-providers': minor
---

Introduce a shared debug logging flag and utilities, wiring core middleware and the model router to use the centralized toggle.

Add configurable log levels to the shared logger so packages can opt into TRACE/FATAL style verbosity when debugging.
