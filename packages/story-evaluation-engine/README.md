# @writers-block/story-evaluation-engine

AI-powered story evaluation engine for WritersBlock. The package provides core evaluation logic for assessing draft adherence to story sparks and generating contextual next-step suggestions.

## Features

- **Prompt Adherence Evaluation**: Three-pillar scoring system (genre, plot point, world setting) with weighted calculation
- **Next-Step Suggestions**: Contextual guidance from predefined buckets to help writers progress their drafts
- **Pure Evaluation Logic**: No API-specific concerns - session IDs, user context, and persistence are handled by calling services

## Installation

```bash
pnpm add @writers-block/story-evaluation-engine
```

## Quick Start

### Evaluating Prompt Adherence

```ts
import {
  evaluateAdherence,
  type EvaluationContext,
  type DraftContent,
} from '@writers-block/story-evaluation-engine';

const context: EvaluationContext = {
  genre: {
    id: 'mystery.classic',
    name: 'Mystery',
    description: 'Investigations and hidden motives.',
  },
  plotPoint: {
    id: 'plot-secret',
    plotPoint: 'Secret Revealed',
    premise: 'A buried truth crawls back to the surface.',
  },
  worldSetting: {
    id: 'fog_harbor',
    name: 'Fog Harbor',
    description: 'A quiet coastal town cloaked in mist.',
  },
};

const draftContent: DraftContent = {
  plainText: 'The fog rolled in as Detective Miller arrived at the harbor...',
};

const result = await evaluateAdherence(
  { context, draftContent },
  {
    providerOverride: 'openai.gpt-4o-mini',
  },
);

console.log(result.promptAdherenceScore); // 7.2
console.log(result.breakdown.genre.status); // 'worksWell'
console.log(result.breakdown.plotPoint.rationale); // Detailed feedback
```

### Generating Next Steps

```ts
import { evaluateNextSteps } from '@writers-block/story-evaluation-engine';

const result = await evaluateNextSteps({
  draftContent,
  context, // Optional
  adherenceResult, // Optional - if adherence evaluation was performed
});

result.nextSteps.forEach((suggestion) => {
  console.log(`${suggestion.bucket}: ${suggestion.tip}`);
});
```

## API

### Core Functions

- `evaluateAdherence(input, options?)` - Evaluates draft adherence to story spark context
- `evaluateNextSteps(input, options?)` - Generates contextual next-step suggestions

### Types

- `EvaluationContext` - Story spark context (genre, plotPoint, worldSetting)
- `DraftContent` - Draft content with plain text and optional rich text
- `AdherenceResult` - Adherence evaluation result with score, breakdown, and metadata
- `NextStepsResult` - Next-step suggestions with tips and metadata
- `AdherenceBreakdown` - Three-pillar breakdown (genre, plotPoint, worldSetting)
- `NextStepSuggestion` - Individual suggestion with bucket category and tip

### Constants

- Pillar weights: `GENRE_WEIGHT`, `PLOT_POINT_WEIGHT`, `WORLD_SETTING_WEIGHT`
- Score mappings: `SCORE_WORKS_WELL`, `SCORE_PARTIALLY`, `SCORE_MISSING`
- Next step buckets: Predefined categories for suggestions

## Evaluation Rubric

The adherence evaluation uses a three-pillar rubric:

1. **Genre** (40% weight) - Does the draft match the genre's tone and conventions?
2. **Plot Point** (35% weight) - Does the draft incorporate the specified plot point?
3. **World Setting** (25% weight) - Does the draft reflect the world setting details?

Each pillar receives a status: `worksWell`, `partially`, or `missing`, which maps to scores (1.0, 0.6, 0.2) and is combined into a 0-10 weighted score.

## Next Step Buckets

Suggestions are organized into predefined categories:

- `refine the draft`
- `build characters`
- `world building`
- `build on plot`
- `define stakes & conflict`
- `outline the story`
- `write the story`

## Testing

Run the Vitest suite locally with:

```bash
pnpm run test -- --filter=@writers-block/story-evaluation-engine
```

