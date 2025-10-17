# @writers-block/story-prompt-generator

Unified story prompt generation utilities for WritersBlock. The package owns:

- The AI-backed `generatePrompt` workflow used by hosted prompt generation.
- The curated preset catalogs (genres, plot points, world settings).

Everything needed to build AI-backed prompts and manage curated presets now lives in a single dependency.

## Installation

```bash
pnpm add @writers-block/story-prompt-generator
```

## Quick start

```ts
import {
  generatePrompt,
  PromptGenInput,
  type PromptGenInputType,
} from '@writers-block/story-prompt-generator';

const payload: PromptGenInputType = {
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
const validated = PromptGenInput.parse(payload);

const result = await generatePrompt(validated, {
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

```ts
import {
  listGenres,
  listPlotPoints,
  listWorldSettings,
  getPresetCatalogs,
  findGenreById,
} from '@writers-block/story-prompt-generator';

const genres = listGenres();
const preset = findGenreById('fantasy');
const allCatalogs = getPresetCatalogs();
```

All catalog data is validated with Zod during module initialisation. Invalid JSON throws on import, preventing partial builds.

### Types

Key exported types:

- `Genre`, `PlotPoint`, `WorldSetting`, and `PromptCatalogs` describe preset structures.
- `PromptGenInput`, `PromptGenInputType`, `PromptGenOutput`, and `PromptGenOutputType` back the AI router workflow.

## Testing

Run the Vitest suite locally with:

```bash
pnpm run test -- --filter=@writers-block/story-prompt-generator
```
