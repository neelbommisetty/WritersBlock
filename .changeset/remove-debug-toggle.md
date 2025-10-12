---
'@writers-block/logger': major
'@writers-block/ai-providers': major
'@writers-block/api': patch
---

Drop the global debug toggle in favour of log-level only configuration, update the AI model router to expose explicit log-level controls, and have the API auto-load `.env` files for local setup.
