---
"@writersblock/api": patch
"ai-providers": patch
---

- ensure workspace packages resolve via `workspace:*` specifiers so dependency builds precede type-check, test, and dev tasks
- align TypeScript configs so local builds expose declarations without requiring manual pre-builds, and add shared ambient types for external modules
