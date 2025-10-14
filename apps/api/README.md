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

The API automatically loads environment variables from a local [`.env`](./.env.example) file. Copy `.env.example` to `.env` and populate the values that apply to your workspace before starting the server. Set the `PORT` environment variable (default `4000`) or `LOG_LEVEL` to adjust runtime behaviour, provide provider API keys so bootstrap helpers can register model defaults, and configure Clerk credentials so authentication can protect the routes.

### Provider credentials

The API bootstraps provider credentials inside [`src/bootstrapProviders.ts`](./src/bootstrapProviders.ts) by calling the `setOpenAIDefaults`, `setAnthropicDefaults`, and `setGeminiDefaults` helpers from `@writers-block/ai-providers`. Supply the following environment variables before starting the server so those helpers can register defaults:

- `OPENAI_API_KEY`
- `ANTHROPIC_API_KEY`
- `GOOGLE_GEMINI_API_KEY`

Provide whichever keys match the models you plan to route. Missing keys simply prevent that provider's models from being registered.

### Authentication

All API routes require a signed-in Clerk session. The Hono server wires up [`@hono/clerk-auth`](https://github.com/honojs/middleware/tree/main/packages/clerk-auth) with the [`CLERK_SECRET_KEY`](https://clerk.com/docs/reference/backend-api/tag/Keys) configured in your `.env`. The Next.js front end should proxy requests with a Clerk-issued JWT created from the `CLERK_JWT_TEMPLATE_NAME` you configure so the API can validate the session. If either value is missing the API will refuse the request with a `401` or `403` response describing the authentication failure.

## Route reference

All responses are JSON. Error payloads follow the `{ "error": { "code": string, "message": string } }` shape.

### `GET /genres`

Returns the curated genre catalog from `@writers-block/story-prompt-generator`. Requests must include a valid Clerk session token; otherwise the API responds with `{ "error": { "code": "UNAUTHENTICATED" } }`.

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

Returns `{ "plotPoints": PlotPoint[] }` from the preset helper. The request must be authenticated.

### `GET /world-settings`

Returns `{ "worldSettings": WorldSetting[] }` from the preset helper. The request must be authenticated.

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

If any ids fail validation the route responds with `400` and an error message describing the missing entry. Requests without a valid Clerk session are rejected with `401`/`403` so the client can re-authenticate. A successful response looks like:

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
