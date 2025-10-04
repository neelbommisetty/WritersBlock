# @writers-block/prompt-core

Core prompt generation primitives for the WritersBlock workspace. The library combines
structured catalog data (genres, plot points, and world settings) with lightweight
text-templating and lexical polishing utilities. It is intentionally framework-agnostic so it
can be consumed from CLI scripts, HTTP APIs, or browser apps.

> Looking to integrate an LLM or enforce structured responses? See [`libs/ai-core`](../../libs/ai-core/) for the shared model
> contract and middleware, and [`libs/ai-providers`](../../libs/ai-providers/) for the provider adapters and router that return
> ready-to-use models. `@writers-block/prompt-core` now focuses solely on prompt construction.

## Installation

The package is published as part of the WritersBlock monorepo and exposed through pnpm
workspaces.

```bash
# from the repository root
pnpm install
```

When consumed from another workspace package:

```ts
import { render_prompt, generatePromptBatch } from '@writers-block/prompt-core';
```

## Exports at a glance

| Symbol | Type | Description |
| --- | --- | --- |
| `render_prompt` | `(genre, plotPoint, setting, seedOrOptions?) => string` | Renders a single multi-sentence writing prompt using the active templates and lexical polishing pipeline. |
| `generatePromptBatch` | `(source, options?) => PromptBatchItem[]` | Generates multiple prompts by sampling combinations of genres, plot points, and settings. |
| `getGenreLabel` / `getSettingLabel` | `(entity) => string` | Normalises catalog entries into human-readable labels for UI or logging. |
| `Genre`, `PlotPoint`, `WorldSetting`, `RenderOptions` | Interfaces | Shape definitions expected by the renderer. |
| `PromptBatchItem`, `PromptBatchMode`, `PromptBatchOptions`, `PromptBatchSource` | Interfaces & type aliases | Batch generation options and result metadata. |

## Rendering a single prompt

```ts
import { render_prompt } from '@writers-block/prompt-core';
import type { Genre, PlotPoint, WorldSetting } from '@writers-block/prompt-core';

const genre: Genre = {
  id: 'mystery',
  genre: 'Mystery',
  motifs: ['clues', 'whispers'],
  voiceHints: ['noirish'],
};

const plotPoint: PlotPoint = {
  id: 'missing-curator',
  plotPoint: 'A museum curator vanishes during a gala.',
  premise: 'A rookie detective is thrust into the spotlight to solve the disappearance.',
  conflict: 'Every clue points to a different member of the curator\'s family.',
  novelty: 'traditional',
  stakes: 'The museum will lose its funding if the case is not closed.',
};

const setting: WorldSetting = {
  id: 'midnight-gallery',
  name: 'Midnight Gallery',
  description: 'A labyrinthine art gallery bathed in flickering neon',
  worldTime: 'Present day',
  scale: 'City block',
  worldType: 'Urban',
  texture: ['fluorescent'],
};

const prompt = render_prompt(genre, plotPoint, setting, { seed: 42 });
console.log(prompt);
```

`render_prompt` accepts either a numeric seed or a `RenderOptions` object. Providing a seed
makes the lexical sampling (voice hints, motifs, descriptors) deterministic so the same input
produces identical prompts.

## Batch generation

Use `generatePromptBatch` to produce multiple prompts in one call. Supply the available
catalog entries and choose a sampling strategy through `PromptBatchOptions`.

```ts
import { generatePromptBatch } from '@writers-block/prompt-core';

const batch = generatePromptBatch(
  {
    genres: [genreA, genreB],
    plotPoints: [plotPointA, plotPointB, plotPointC],
    settings: [settingA, settingB],
  },
  {
    mode: 'random',
    count: 4,
    seed: 1234,
  },
);

batch.forEach((item) => {
  console.log(`#${item.index} (seed ${item.seed})`);
  console.log(item.prompt);
});
```

### Sampling modes

- `random` (default): samples combinations with replacement using a deterministic RNG when a
  seed is provided. The default batch size matches the largest catalog length unless a `count`
  override is supplied.
- `cartesian`: iterates through every possible combination of the supplied catalogs. Use
  `count` to truncate the cartesian product.

Every `PromptBatchItem` includes the genre, plot point, setting, prompt text, and the exact seed
used for rendering so prompts can be reproduced later.

## How the renderer works

1. **Template selection** – `render_prompt` randomly selects one of the template functions in
   [`templates.ts`](./src/templates.ts) to stitch together catalog details.
2. **Lexical context** – `createLexicalContext` combines motif, texture, and voice hints from the
   genre and setting to provide extra vocabulary for the template.
3. **Polishing** – `polishText` removes repeated words, normalises whitespace, and swaps in
   synonyms to keep the output varied.

To customise prompt flavour you can extend the template list or augment the lexical data your
catalogs provide (e.g., add more `voiceHints`, `motifs`, or `texture` entries).

## Catalog expectations

The renderer intentionally tolerates partially populated records. When labels are missing it
falls back to IDs or safe defaults (`"story"`, `"setting"`). That said, providing the following
fields unlocks the richest output:

- **Genres**: `genre`, `name`, `voiceHints`, and `motifs`.
- **Plot points**: `premise`, `conflict`, and optional `stakes`.
- **Settings**: `description`, `worldRulesBlurb`, `texture`, and `placeKeywords`.

## Building & testing

```bash
pnpm build
pnpm test
```

The build drives a Rollup pipeline that bundles the TypeScript entry point, emits `dist/index.js`
plus `dist/index.d.ts`, and copies the JSON presets into `dist/presets/` for runtime loading.
Tests are defined with Vitest under `src/__tests__/` and exercise the rendering and batching
behaviour.
