---
"ai-core": patch
"ai-providers": patch
"prompt-core": patch
"@writersblock/api": patch
---

- align package build scripts to delegate dependency orchestration to Turborepo across libraries and applications
- rely on Turborepo to prime dependency builds and type-checks before package-specific scripts run
