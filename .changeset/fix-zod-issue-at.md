---
'@writers-block/api': patch
---

Replace use of `Array.prototype.at` when reading validation errors so the build targets TypeScript's current lib configuration without requiring ES2022 support.
