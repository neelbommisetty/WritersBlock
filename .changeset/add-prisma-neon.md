---
"@writers-block/api": major
"@writers-block/story-prompt-generator": major
---

Adopt Prisma with Neon-hosted Postgres for prompt history storage, ship the initial schema keyed by Clerk user ids, move prompt catalogs into database-backed tables (seeded from API fallback JSON), wire Prisma client generation into the package build/typecheck scripts, and trim prompt generation inputs to catalog selections plus optional hints.
