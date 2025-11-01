---
"@writers-block/api": patch
---

Refactor API server.ts into service pattern for better maintainability. Extract route handlers into domain-specific service modules (catalog, storySpark, storySparkHistory, sessions), split tests by service, and update documentation to reflect the new organization pattern.
