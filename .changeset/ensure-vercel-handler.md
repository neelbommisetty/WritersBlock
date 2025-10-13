---
"@writers-block/api": patch
---

- export a bound Node runtime handler for Vercel deployments
- bootstrap AI provider defaults when the handler module loads so environment configuration applies on Vercel
- rely on the server module bootstrap so local Node entry points do not reconfigure providers twice
