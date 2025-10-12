---
'@writers-block/logger': minor
'@writers-block/ai-core': minor
'@writers-block/ai-providers': minor
'@writers-block/story-prompt-generator': minor
'@writers-block/api': patch
---

Implement workspace-wide logging defaults and instrumentation using the shared logger. Production builds now emit info-level
output by default, while dev workflows enable trace/debug logs and expose runtime overrides. Configure verbosity with the
standard `LOG_LEVEL` environment variable (legacy overrides remain supported).
