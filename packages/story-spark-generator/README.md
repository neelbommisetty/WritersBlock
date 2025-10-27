# @writers-block/story-spark-generator

Unified story spark generation utilities for WritersBlock. The package owns:

- The AI-backed `generateStorySpark` workflow used by hosted spark generation.
- Zod schemas and TypeScript types for genres, plot points, and world settings.

Everything needed to build AI-backed prompts and manage curated presets now lives in a single dependency.

## Installation

```bash
pnpm add @writers-block/story-spark-generator
```

## Quick start

```ts
import {
  generateStorySpark,
  StorySparkGenInput,
  type StorySparkGenInputType,
} from '@writers-block/story-spark-generator';

const payload: StorySparkGenInputType = {
  genre: {
    id: 'mystery.classic',
    name: 'Mystery',
    description: 'Investigations and hidden motives.',
  },
  plotPoint: {
    id: 'plot-secret',
    plotPoint: 'Secret Revealed',
    premise: 'A buried truth crawls back to the surface.',
    conflict: 'Loyalties crumble as the truth spreads.',
    novelty: 'traditional',
  },
  setting: {
    id: 'fog_harbor',
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
    worldTime: 'Modern',
    scale: 'Town',
    worldType: 'Realistic',
    novelty: 'traditional',
  },
  includeHint: true,
};

// Optional local validation before calling the AI router
const validated = StorySparkGenInput.parse(payload);

const result = await generateStorySpark(validated, {
  providerOverride: 'openai.gpt-4o-mini',
});

// Omitting includeHint in the payload falls back to true.

// Opt into premium tiers by swapping in keys such as 'openai.gpt-5-pro'
// or 'anthropic.claude-4-sonnet-latest'.

// Without an override the workspace default failover rotates between
// 'openai.gpt-4o-mini', 'anthropic.claude-3.5-haiku-latest', and
// 'google.gemini-2.5-flash-lite'.

console.log(result.title);
```

## Preset catalogs

Preset data ships with the package and is accessible at runtime. Each accessor returns cloned objects so callers can safely mutate the results without affecting subsequent reads.

Catalog data now lives in the API database. Use the API endpoints or Prisma models to
retrieve presets, then pass the selected objects into `generatePrompt`.

All catalog data is validated with Zod during module initialisation. Invalid JSON throws on import, preventing partial builds.

### Types

Key exported types:

- `Genre`, `PlotPoint`, `WorldSetting`, and `StorySparkCatalogs` describe preset structures.
- `StorySparkGenInput`, `StorySparkGenInputType`, `StorySparkGenOutput`, and `StorySparkGenOutputType` back the AI router workflow.

## Testing

Run the Vitest suite locally with:

```bash
pnpm run test -- --filter=@writers-block/story-spark-generator
```
