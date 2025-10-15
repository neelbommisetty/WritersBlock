# @writers-block/api

The API package exposes a Hono-powered HTTP surface for the story prompt generator presets. It is intended to power the WritersBlock web experience and any future integrations that need prompt metadata.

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

`POST /prompt` and `GET /prompt/random` require a valid Clerk session. Requests to those routes that arrive without authentication receive `401 UNAUTHENTICATED`, while sessions that cannot resolve a `userId` receive `403 FORBIDDEN`. The catalog endpoints (`/genres`, `/plot-points`, `/world-settings`) skip the authentication guard so they can be read without signing in.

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

## Route reference

All responses are JSON. Error payloads follow the `{ "error": { "code": string, "message": string } }` shape.

### `GET /genres`

Returns the curated genre catalog from `@writers-block/story-prompt-generator`:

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

### `POST /prompt`

Request body:

```json
{
  "genreId": "fantasy.epic",
  "plotPointId": "plot.call-to-adventure",
  "worldSettingId": "setting.mystic-forest",
  "creativity": "balanced",
  "perspective": "third",
  "audience": "Young adult readers",
  "includeHint": true,
  "temperature": 0.8
}
```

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
  }
}
```

### `GET /prompt/random`

Samples a random genre, plot point, and world setting before calling `generatePrompt`. The response structure matches `POST /prompt`.
