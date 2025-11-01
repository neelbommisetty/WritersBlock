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
  storyDraftAdherence,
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

const result = await storyDraftAdherence(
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
import { storyDraftNextSteps } from '@writers-block/story-evaluation-engine';

const result = await storyDraftNextSteps({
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

- `storyDraftAdherence(input, options?)` - Evaluates draft adherence to story spark context
- `storyDraftNextSteps(input, options?)` - Generates contextual next-step suggestions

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

## Quality Evaluation Framework

The package includes an internal quality evaluation framework to assess output quality for both adherence and next steps evaluations. This enables tracking quality metrics over time and comparing model performance.

### Enabling Quality Logging

Quality evaluation is opt-in and controlled via the `EVAL_QUALITY_LOGGING` environment variable:

```bash
EVAL_QUALITY_LOGGING=true
```

When enabled, quality scores are logged at DEBUG level for each evaluation. The framework evaluates:

**Adherence Quality Metrics:**
- Rationale specificity (presence of evidence citations)
- Rationale depth (appropriate length: 2-3 sentences, ~100-300 chars)
- Tip quality (actionable and specific when provided)
- Score calibration (does calculated score align with breakdown statuses?)

**Next Steps Quality Metrics:**
- Suggestion count (target: 3-5 suggestions)
- Tip specificity (actionable, concrete advice with action verbs)
- Bucket diversity (variety across suggestion categories)
- Tip quality (substantive, 40-150 characters ideal)

Quality scores range from 0-1, with detailed sub-scores and feedback for each dimension.

### Using Quality Evaluators (Development/Debugging)

The quality evaluators can be imported for programmatic quality assessment:

```ts
import {
  evaluateAdherenceQuality,
  evaluateNextStepsQuality,
} from '@writers-block/story-evaluation-engine';

// Evaluate adherence quality
const adherenceResult = await storyDraftAdherence(input);
const qualityScore = evaluateAdherenceQuality(adherenceResult, context);
console.log('Overall quality:', qualityScore.overall);
console.log('Sub-scores:', qualityScore.scores);
console.log('Feedback:', qualityScore.feedback);

// Evaluate next steps quality
const nextStepsResult = await storyDraftNextSteps(input);
const qualityScore = evaluateNextStepsQuality(nextStepsResult, draftLength);
console.log('Overall quality:', qualityScore.overall);
```

## Testing

Run the Vitest suite locally with:

```bash
pnpm run test -- --filter=@writers-block/story-evaluation-engine
```

