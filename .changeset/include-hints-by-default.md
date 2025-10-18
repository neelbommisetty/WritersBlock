---
'@writers-block/api': patch
'@writers-block/story-prompt-generator': patch
---

Align prompt generation defaults so hints are included unless explicitly disabled. API requests that omit `includeHint` now persist hint-enabled prompts, and history records reflect the updated default.
