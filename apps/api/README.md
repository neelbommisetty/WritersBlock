# @writers-block/api

The API package exposes a Hono-powered HTTP surface for the story spark generator presets. It is intended to power the WritersBlock web experience and any future integrations that need prompt metadata.

## Getting started

Install dependencies from the workspace root and then run the package scripts through Turborepo filters:

```bash
pnpm install
pnpm dev --filter @writers-block/api        # Start the Hono server with ts-node
pnpm test --filter @writers-block/api       # Execute Vitest against the API routes
pnpm lint --filter @writers-block/api       # Lint the API sources
pnpm typecheck --filter @writers-block/api  # Type-check the API workspace
```

The API automatically loads environment variables from a local [`.env`](./.env.example) file. Copy `.env.example` to `.env` and populate the values that apply to your workspace before starting the server. Set the `PORT` environment variable (default `4000`) or `LOG_LEVEL` to adjust runtime behaviour, and provide provider API keys so bootstrap helpers can register model defaults.

### Authentication

Clerk secures the prompt generation endpoints while allowing public access to the catalog listings. Populate the following environment variables to satisfy the authentication middleware and the Next.js proxy that exchanges session tokens for backend JWTs:

- `CLERK_PUBLISHABLE_KEY` – Publishable key used by the middleware to validate incoming requests.
- `CLERK_SECRET_KEY` – Backend secret that authorises server-side API calls.
- `CLERK_JWT_TEMPLATE_NAME` – Name of the Clerk JWT template that the Next.js proxy should request when forwarding requests to the API.

`POST /story-sparks` and `GET /story-sparks/random` require a valid Clerk session. Requests to those routes that arrive without authentication receive `401 UNAUTHENTICATED`, while sessions that cannot resolve a `userId` receive `403 FORBIDDEN`. The catalog endpoints (`/genres`, `/plot-points`, `/world-settings`) skip the authentication guard so they can be read without signing in.

### Provider credentials

The API bootstraps provider credentials inside [`src/bootstrapProviders.ts`](./src/bootstrapProviders.ts) by calling the `setOpenAIDefaults`, `setAnthropicDefaults`, and `setGeminiDefaults` helpers from `@writers-block/ai-providers`. Supply the following environment variables before starting the server so those helpers can register defaults:

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `GOOGLE_GEMINI_API_KEY`

Provide whichever keys match the models you plan to route. Missing keys simply prevent that provider's models from being registered.

### Analytics instrumentation

The API can forward prompt lifecycle events to PostHog. Configure the following environment variables to enable analytics:

- `POSTHOG_API_KEY` – Project API key used to authenticate with PostHog. Leave empty to disable analytics locally.
- `POSTHOG_HOST` – Optional PostHog host override. Defaults to `https://us.i.posthog.com`.

When the API key is missing the analytics helpers safely no-op.

### Database (Prisma + Neon)

Story spark history is persisted with Prisma to a Neon-hosted Postgres instance. Set the following variables in `.env`:

- `DATABASE_URL` – Pooled Neon connection string for the branch you want to run against (append `?sslmode=require`).
- When you need a dedicated shadow database for `prisma migrate dev`, supply it via
  `--override shadow-database-url="postgres://..."` or set `PRISMA_SHADOW_DATABASE_URL` before running
  the command.

On boot the API seeds the `GenrePreset`, `PlotPointPreset`, and `WorldSettingPreset` tables from the bundled fallback JSON when
they are empty. Update those tables (and the fallback files under `src/catalog/fallback/`) together whenever catalog data
evolves.

Useful commands:

```bash
pnpm --filter @writers-block/api prisma:generate  # Regenerate Prisma Client types
pnpm --filter @writers-block/api prisma:migrate   # Apply checked-in migrations with migrate deploy
pnpm --filter @writers-block/api db:seed          # Seed catalog tables from the fallback JSON files
```

The `build` and `typecheck` scripts run `prisma:generate` automatically, so freshly cloned environments
can type-check without extra manual steps. Re-run the command manually whenever you edit the schema to
refresh generated types ahead of other tasks.

Prompt rows store the Clerk `userId` string in the `clerkUserId` column. There is no local `User`
table—add one later only if you need to persist metadata that Clerk does not provide.

The Prisma schema lives in [`prisma/schema.prisma`](./prisma/schema.prisma) and migrations are tracked in [`prisma/migrations`](./prisma/migrations). The former hosted preview environment has been retired; run `pnpm --filter @writers-block/api prisma:migrate` only against a database you explicitly configure for local development.

Writing sessions and their AI evaluations persist to the `WritingSession` and `WritingSessionEvaluation`
tables respectively. Sessions store the TipTap JSON payload, plain-text snapshot, prompt linkage, and evaluation
preference toggle. Every evaluation record includes the weighted adherence score, breakdown payload, suggestion list,
service metadata, and timing details.

## Route reference

All responses are JSON. Error payloads follow the `{ "error": { "code": string, "message": string } }` shape.

### `GET /genres`

Returns the curated genre catalog from `@writers-block/story-spark-generator`:

```json
{
  "genres": [
    {
      "id": "fantasy.epic",
      "name": "Epic Fantasy",
      "description": "Sweeping quests and ancient prophecies."
    }
  ]
}
```

### `GET /plot-points`

Returns `{ "plotPoints": PlotPoint[] }` from the preset helper.

### `GET /world-settings`

Returns `{ "worldSettings": WorldSetting[] }` from the preset helper.

### `POST /story-sparks`

Request body:

```json
{
  "genreId": "fantasy.epic",
  "plotPointId": "plot.call-to-adventure",
  "worldSettingId": "setting.mystic-forest",
  "includeHint": true
}
```

Omit `includeHint` to default back to hint generation.

If any ids fail validation the route responds with `400` and an error message describing the missing entry. A successful response looks like:

```json
{
  "prompt": {
    "title": "Shadows of the Canopy",
    "prompt": "Write about a young mage charting the glowing forest.",
    "hint": "Lean into sensory details that highlight the mystery."
  },
  "genre": {
    "id": "fantasy.epic",
    "name": "Epic Fantasy",
    "description": "Sweeping quests and ancient prophecies."
  },
  "plotPoint": {
    "id": "plot.call-to-adventure",
    "plotPoint": "Call to Adventure",
    "premise": "A hero is summoned to leave their village.",
    "conflict": "The path forward is full of unknown perils.",
    "novelty": "traditional"
  },
  "worldSetting": {
    "id": "setting.mystic-forest",
    "name": "Mystic Forest",
    "description": "An ancient forest humming with arcane energy.",
    "worldTime": "Dusk",
    "scale": "Regional",
    "worldType": "Mythic Realm",
    "novelty": "traditional"
  },
  "history": {
    "id": "history_123",
    "status": "BACKLOG",
    "isFavorite": false,
    "includeHint": true,
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:00:00.000Z",
    "prompt": {
      "title": "Shadows of the Canopy",
      "body": "Write about a young mage charting the glowing forest.",
      "hint": "Lean into sensory details that highlight the mystery."
    },
    "genre": {
      "id": "fantasy.epic",
      "name": "Epic Fantasy",
      "description": "Sweeping quests and ancient prophecies."
    },
    "plotPoint": {
      "id": "plot.call-to-adventure",
      "name": "Call to Adventure",
      "premise": "A hero is summoned to leave their village.",
      "conflict": "The path forward is full of unknown perils."
    },
    "worldSetting": {
      "id": "setting.mystic-forest",
      "name": "Mystic Forest",
      "description": "An ancient forest humming with arcane energy.",
      "worldTime": "Dusk",
      "scale": "Regional",
      "worldType": "Mythic Realm"
    }
  }
}
```

Every successful response persists a story spark history record tied to the Clerk `userId`. Use the history endpoints below to
surface those records in UIs.

### `GET /story-sparks/random`

Samples a random genre, plot point, and world setting before calling `generatePrompt`. The response structure matches `POST /story-sparks`,
including the persisted `history` entry.

### `GET /story-sparks`

Returns saved story spark history entries for the authenticated Clerk user. Query parameters:

- `status` – Optional prompt status filter. Accepts comma-separated values from `BACKLOG`, `IN_PROGRESS`, `COMPLETED`, or `ARCHIVED`.
- `favorite` – Optional boolean (`true` / `false`) to restrict results to favorites.
- `genreId`, `plotPointId`, `worldSettingId` – Optional catalog filters.
- `group` – When set to `collection`, the response groups prompts by status (`inProgress`, `completed`, `backlog`, `archived`). Combine with `favorite=true` to narrow the entries included in each group.

Without the `group` query parameter, the endpoint responds with:

```json
{
  "total": 1,
  "prompts": [/* PromptHistoryEntry */]
}
```

When `group=collection`, the response changes to:

```json
{
  "total": 5,
  "groups": {
    "inProgress": [],
    "completed": [],
    "backlog": [/* … */],
    "archived": []
  }
}
```

### `PATCH /prompt/history/:historyId`

Updates the `status` and/or `isFavorite` fields for a story spark history record. Provide a JSON body with at least one field:

```json
{
  "status": "IN_PROGRESS",
  "isFavorite": true
}
```

When the record belongs to the authenticated user the endpoint returns `{ "prompt": PromptHistoryEntry }`. Attempts to update a record
that is missing or owned by another user respond with `404 PROMPT_HISTORY_NOT_FOUND`.

### `PATCH /sessions/:sessionId`

Creates or updates the authoring session associated with `sessionId`. The route requires authentication and stores the
TipTap document, plain-text dump, prompt linkage, session status, and adherence toggle. Provide at least one field in the body:

```json
{
  "promptHistoryId": "history_123",
  "status": "IN_PROGRESS",
  "includePromptAdherence": true,
  "content": { "type": "doc", "content": [] },
  "plainText": "The mage maps the glowing trees."
}
```

When `promptHistoryId` is supplied, it must belong to the authenticated user or the API responds with `404 PROMPT_HISTORY_NOT_FOUND`.
Successful writes respond with `{ "session": WritingSession }` where date fields are ISO-8601 strings and `content` echoes the TipTap
JSON snapshot.

### `POST /sessions/:sessionId/evaluations`

Triggers a brain-dump evaluation for the session. The API loads the saved content, passes it through the placeholder evaluator,
persists the response, and returns the latest evaluation summary:

```json
{
  "evaluation": {
    "id": "evaluation_123",
    "sessionId": "session_123",
    "includePromptAdherence": true,
    "promptAdherenceScore": 6.6,
    "breakdown": {
      "genre": {
        "status": "worksWell",
        "rationale": "Stub evaluator: overall genre tone matches expectations."
      },
      "plotPoint": {
        "status": "partially",
        "rationale": "Stub evaluator: call out the key plot beat explicitly to strengthen alignment."
      },
      "worldSetting": {
        "status": "missing",
        "rationale": "Stub evaluator: add vivid details about the world to anchor the setting."
      }
    },
    "nextSteps": [
      { "bucket": "refine the brain dump", "tip": "Tighten the central spark into one vivid sentence." },
      { "bucket": "build characters", "tip": "Add a contrasting trait that pushes your protagonist." },
      { "bucket": "define stakes & conflict", "tip": "Spell out what happens if the plan fails." }
    ],
    "metadata": {
      "adherence": { "durationMs": 320, "source": "stub-evaluator" },
      "nextSteps": { "durationMs": 210, "source": "stub-evaluator" }
    },
    "durationMs": 530,
    "evaluatedAt": "2024-01-02T00:02:00.000Z"
  },
  "session": {
    "id": "session_123",
    "currentEvaluationId": "evaluation_123",
    "includePromptAdherence": true,
    "promptHistoryId": "history_123",
    "status": "IN_PROGRESS",
    "updatedAt": "2024-01-02T00:02:00.000Z"
  }
}
```

Pass `{ "includePromptAdherence": false }` in the request body to skip the adherence check and only request next-step guidance. The
current implementation uses a stubbed evaluator; plug in the real story-evaluation service later without changing the route contract.
