# WritersBlock

WritersBlock is a cross-platform writing assistant that combines inspiration tools, a focused drafting experience, automated feedback, and a peer review workflow. The repository contains three main parts:

- **backend/** – a FastAPI application backed by PostgreSQL/SQLModel that exposes prompt generation, story management, evaluation, peer review, and progress tracking endpoints. It now supports exchanging Supabase Auth access tokens for first-party API tokens.
- **backend-node/** – an Express + Prisma service backed by PostgreSQL that authenticates requests with Supabase JWTs. It ships with a minimal `Story` API and will grow as features migrate from Python to Node.js.
- **frontend/** – a Next.js 14 React client styled with Tailwind CSS. The web app integrates with Supabase Auth for open-source, low-cost authentication and communicates with the backend through a typed API client.

## Backend overview

The FastAPI service is organised into modular routers and services:

- `routers/auth.py` implements account registration, login, a Supabase token exchange endpoint, and token-based authentication using short-lived API tokens sent via the `X-Auth-Token` header.
- `routers/prompts.py` generates prompts by combining translatable prompt components stored in the database.
- `routers/stories.py` handles story CRUD, autosave revisions, evaluation requests, and exposes revision history and associated reviews.
- `routers/reviews.py` manages peer reviews, applies safeguards such as time-on-page validation, reviewer quotas, and review bombing detection.
- `routers/stats.py` aggregates evaluation history to produce personalised recommendations.

Key services provide the domain logic:

- `services/prompt_service.py` loads prompt components (seeded from `app/data/prompts/*.json`) and assembles prompt combinations.
- `services/evaluation_service.py` analyses readability, style, grammar, prompt adherence, and produces suggestions.
- `services/review_service.py` enforces review limits, weights feedback by reviewer reputation, and detects coordinated review spikes.
- `services/stats_service.py` aggregates scores over time and surfaces recommendations.
- `services/supabase_auth.py` validates Supabase JWTs (via JWKS) so they can be exchanged for WritersBlock API tokens without running custom auth infrastructure.

The SQLModel data layer defines tables for users, prompts, stories, revisions, evaluations, reviews, and authentication tokens. During startup the app creates the PostgreSQL schema (or whichever SQL database you point it at) and seeds prompt components from external JSON files, making it straightforward to add new languages.

### Running the API locally

1. Create a virtual environment and install dependencies:

   ```bash
   cd backend
   python -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   ```

2. Start PostgreSQL and configure environment variables (these can also be placed in a `.env` file that Pydantic will read):

   ```bash
   docker run --name writersblock-postgres -e POSTGRES_PASSWORD=postgres -p 5432:5432 -d postgres:16
   docker exec writersblock-postgres createdb -U postgres writersblock
   export DATABASE_URL="postgresql+psycopg://postgres:postgres@localhost:5432/writersblock"
   export SUPABASE_JWKS_URL="https://your-project.supabase.co/auth/v1/keys"
   export SUPABASE_JWT_AUDIENCE="authenticated"
   export SUPABASE_JWT_ISSUER="https://your-project.supabase.co/auth/v1"
   export SUPABASE_DEFAULT_LANGUAGE="en"
   # Optional: override auth token TTL, Supabase defaults, etc.
   ```

   Adjust the URL if you prefer to target an existing database instead. The JWKS endpoint is available whether you self-host Supabase (open source) or use the free tier.

3. Start the FastAPI server:

   ```bash
   uvicorn app.main:app --reload
   ```

   The API will listen on `http://localhost:8000`.

> **Tip:** If you previously ran against SQLite, set `DATABASE_URL` to your PostgreSQL instance and drop/recreate the schema so SQLModel can rebuild the tables with the Supabase identity columns.

### Key endpoints

- `POST /auth/register`, `POST /auth/login` – manage accounts, returning a token via the `X-Auth-Token` header for subsequent calls.
- `POST /auth/supabase` – exchange a Supabase access token for a WritersBlock API token; the backend will create or update a user tied to the Supabase identity.
- `GET /prompts/components/{type}` and `POST /prompts/generate` – fetch prompt components and create combined prompts.
- `POST /stories` / `PATCH /stories/{id}` – create and update stories, `POST /stories/{id}/autosave` stores revision history.
- `POST /stories/{id}/evaluate` – run the evaluation engine and persist the resulting metrics and suggestions.
- `POST /reviews/story/{id}` – submit a weighted review (requires sufficient time-on-page and respects daily limits).
- `GET /stats/me` – return aggregated scores, trends, and skill recommendations.

## Node backend (preview)

The `backend-node/` directory contains a companion Express server backed by Prisma/PostgreSQL and secured with Supabase JWTs. It starts with a focused feature set for managing stories so features can transition from the Python service over time while reusing the same Supabase project and database.

### Running the Node API locally

1. Install dependencies and create an environment file:

   ```bash
   cd backend-node
   npm install
   cp .env.example .env
   ```

2. Update `.env` with your Postgres connection string and Supabase JWKS/audience/issuer values. These mirror the settings used by the Python service.

3. Generate Prisma types and run the initial migration:

   ```bash
   npm run prisma:generate
   npm run prisma:migrate --name init
   ```

4. Start the dev server:

   ```bash
   npm run dev
   ```

   The Express app listens on `http://localhost:4000` by default and exposes `GET /health`, `GET /stories`, and `POST /stories`. Requests to `/stories` must include a Supabase access token in the `Authorization` header.

The Node backend and FastAPI service can share the same PostgreSQL instance because both store Supabase UUIDs as primary keys. This makes it easy to migrate routes gradually or to run both stacks side by side.

## Frontend overview

The Next.js client lives in the `frontend/` directory and is organised using the App Router. Major components include:

- `components/providers/translation-provider.tsx` – lightweight i18n context backed by JSON locale files.
- `components/providers/writersblock-provider.tsx` – synchronises Supabase sessions with backend API tokens and user profiles.
- `components/dashboard/*` – prompt builder, autosaving editor, evaluation display, stats charting, and review utilities.
- `components/stats/progress-chart.tsx` – Chart.js visualisation of evaluation trends.

Key frontend features:

- Supabase Auth-powered login and registration using the open-source auth service (self-hosted or managed).
- Prompt generation with selectable or randomised genre, plot, and setting components.
- A Markdown-friendly editor with autosave, manual saves, visibility toggles, and in-place preview.
- Evaluation results with score breakdowns and actionable suggestions.
- Progress analytics that chart trends and surface personalised recommendations.
- Peer review tools to submit feedback, see weighted averages, and flag abusive responses.

### Running the frontend locally

1. Install dependencies and create a local environment file:

   ```bash
   cd frontend
   npm install
   cp .env.local.example .env.local
   ```

2. Update `.env.local` with your Supabase project URL/anon key (self-hosted or free tier) and the WritersBlock API base URL.

3. Start the development server:

   ```bash
   npm run dev
   ```

   The Next.js app runs at `http://localhost:3000` and communicates with the FastAPI backend via `NEXT_PUBLIC_API_BASE_URL`.

The frontend relies only on open-source services (Supabase Auth) and free tooling, keeping operational costs minimal while remaining extensible for future mobile clients.

## Extending the platform

- Add additional prompt languages by dropping new JSON files into `backend/app/data/prompts/` and expanding the frontend locale files under `frontend/locales/`.
- Configure more Supabase providers (OAuth, magic links, etc.) without changing the backend by pointing Supabase Auth at the same project; the `/auth/supabase` endpoint will continue to translate Supabase identities into API tokens.
- Expand the evaluation heuristics by editing `services/evaluation_service.py` and surfacing new metrics in the frontend dashboard.
- Point the app at a different SQL database (e.g., managed PostgreSQL) by updating the `database_url` setting in `config.py` and initialising the schema.

The architecture is intentionally modular to support future mobile apps, richer analytics, and multilingual evaluation engines while keeping infrastructure costs low.
