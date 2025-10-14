---
'@writers-block/web': patch
'@writers-block/api': patch
---
Expose the catalog listing endpoints without Clerk authentication by dropping the token requirement in both the API and proxy routes.
