# @writers-block/story-prompt-generator

Story-focused prompt generation utilities layered on top of the shared AI router and prompt-core catalogs.

## Installation

```bash
pnpm add @writers-block/story-prompt-generator
```

## Usage

```ts
import {
  generatePrompt,
  PromptGenInput,
  type PromptGenInputType,
} from '@writers-block/story-prompt-generator';

const payload: PromptGenInputType = {
  genre: {
    genre: 'Mystery',
    description: 'Investigations and hidden motives.',
    voiceHints: ['tense', 'observant'],
    motifs: ['secrets', 'betrayal'],
  },
  plotPoint: {
    id: 'plot-secret',
    plotPoint: 'Secret Revealed',
    premise: 'A buried truth crawls back to the surface.',
    conflict: 'Loyalties crumble as the truth spreads.',
    novelty: 'traditional',
  },
  setting: {
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
    worldTime: 'Modern',
    scale: 'Town',
    worldType: 'Realistic',
  },
};

// Validate locally if desired
const validated = PromptGenInput.parse(payload);

const result = await generatePrompt(validated, {
  providerOverride: 'openai.gpt-4o-mini',
  temperature: 0.8,
});

console.log(result.title);
```

## API

### `generatePrompt(input, options?)`

Validates the provided payload, builds an instruction prompt, and invokes the shared AI router targeting the `promptGen` service.

- `input` — Any value accepted by `PromptGenInput`. Invalid payloads throw a Zod error.
- `options.providerOverride` — Optional `ModelKey` to force a specific model.
- `options.temperature` — Numeric override forwarded to the model call (falls back to the payload field when omitted).
- `options.signal` — Optional `AbortSignal` propagated to the underlying SDK request.

Returns a promise resolving to `{ title, prompt, hint }` per the `PromptGenOutput` schema.

### Schemas and types

- `PromptGenInput` / `PromptGenInputType` — Validates the structured genre, plot point, and setting payload used to seed the generator.
- `PromptGenOutput` / `PromptGenOutputType` — Guards the AI response shape and is reused during inference.

## Testing

Run the Vitest suite locally with:

```bash
pnpm --filter @writers-block/story-prompt-generator test
```
