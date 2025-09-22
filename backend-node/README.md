# WritersBlock Node Backend

This package provides an Express + Prisma backend that integrates with Supabase Auth. It is intended to run alongside the existing Python/FastAPI backend so the project can progressively migrate features to Node.js.

## Prerequisites

- Node.js 18+
- PostgreSQL 14+ (or a compatible managed instance)
- A Supabase project (self-hosted or managed) configured with JWTs

## Setup

1. Install dependencies:

   ```bash
   cd backend-node
   npm install
   ```

2. Create a `.env` file based on `.env.example` and update the values for your environment:

   ```env
   DATABASE_URL="postgresql://postgres:postgres@localhost:5432/writersblock"
   PORT=4000
   SUPABASE_JWKS_URL="https://your-project.supabase.co/auth/v1/keys"
   SUPABASE_JWT_AUDIENCE="authenticated"
   SUPABASE_JWT_ISSUER="https://your-project.supabase.co/auth/v1"
   # Optional AI assistance service configuration
   AI_SERVICE_URL="https://your-ai-service.example.com"
   AI_SERVICE_API_KEY="your-api-key"
   AI_SERVICE_TIMEOUT_MS=10000
   ```

   The Supabase JWKS endpoint is available for both managed and self-hosted deployments. The audience typically defaults to `authenticated`. Leave the AI service variables empty to fall back to heuristic prompt generation.

3. Generate the Prisma client and run migrations. The schema currently defines Supabase-backed `User` records, prompt component storage shared with the Python service, and a minimal `Story` model that can be expanded as features move from Python:

   ```bash
   npm run prisma:generate
   npm run prisma:migrate --name init
   ```

4. Seed the prompt component data before exercising the `/prompts` routes. The script reapplies migrations to keep the database up to date and mirrors the FastAPI seed data loader:

   ```bash
   npm run seed:prompts
   ```

5. Start the development server:

   ```bash
   npm run dev
   ```

   The API listens on `http://localhost:4000` by default.

## Authentication flow

- Clients send their Supabase access token in the `Authorization: Bearer <token>` header.
- The backend verifies the token signature using the Supabase JWKS endpoint and ensures the configured issuer/audience match.
- A corresponding `User` record is created or updated in PostgreSQL so Prisma models can relate data to Supabase identities.

## Available endpoints

- `GET /health` – simple health check.
- `GET /stories` – returns stories belonging to the authenticated Supabase user.
- `POST /stories` – creates a new story owned by the authenticated Supabase user.
- `GET /prompts/components/:type` – list prompt components for the requested type and language.
- `POST /prompts/generate` – compose a prompt using heuristics or the external AI service.

These routes are intentionally minimal and will grow as more of the Python backend is ported to Node.js.

## Project scripts

- `npm run dev` – start the server with hot reloading via `tsx`.
- `npm run build` – compile TypeScript to JavaScript in `dist/`.
- `npm start` – run the compiled server.
- `npm run prisma:migrate` – apply a development migration.
- `npm run prisma:deploy` – apply production migrations.
- `npm run seed:prompts` – apply migrations and load prompt component JSON from the Python backend.
- `npm run typecheck` – run TypeScript in `--noEmit` mode.

## Development notes

- The Prisma models intentionally reuse Supabase UUIDs as primary keys so data can be shared with the existing backend.
- The Supabase user metadata `full_name` field populates the `displayName` column when available; adjust this mapping if you store names differently.
- Extend `storiesRouter` or add new routers as features transition from the Python service.
