# WritersBlock

WritersBlock is a multi-package workspace focused on rebuilding the prompt generation experience from the ground up. The repo currently hosts the core prompt-construction engine alongside JSON catalogs that seed genres, plot points, and world settings.

## Project structure

- [`package.json`](./package.json) configures a Node.js + TypeScript workspace with shared tooling (TypeScript, ESLint, Prettier, Vitest).
- [`packages/prompt-core/`](packages/prompt-core/) contains the reusable `render_prompt` engine and its unit tests.
- [`data/presets/`](data/presets/) stores the seed catalogs that drive the generator, split into `genres.json`, `plot-points.json`, and `world-settings.json`.

Additional applications (API, UI, etc.) can be added under `apps/` once they are scaffolded.

## Getting started

Install dependencies once at the root and use the npm scripts to work with the repository:

```bash
npm install
npm run build      # Builds the prompt-core package
npm test           # Executes Vitest in run mode across workspaces
npm run lint       # Runs ESLint with the shared TypeScript config
npm run format     # Applies Prettier formatting across the workspace
npm run generate:prompts -- --count 25 --format csv  # Sample prompts for manual review
```

`npm run test:watch` starts Vitest in watch mode for faster feedback during development.

### Generating review batches

Use `npm run generate:prompts` to create large prompt samples for manual review or spreadsheet QA. The command
reads the JSON catalogs under `data/presets/`, generates prompts with deterministic seeds, and supports
multiple output formats:

```bash
# Generate 40 prompts with deterministic sampling and print a Markdown-friendly table
npm run generate:prompts -- --count 40 --seed 123

# Export a CSV batch ready for spreadsheet review
npm run generate:prompts -- --count 100 --format csv > prompts.csv

# Walk every combination of inputs exactly once
npm run generate:prompts -- --mode cartesian
```

## Prompt generator (`prompt-core`)

The `prompt-core` package exposes a `render_prompt` helper that blends together a genre, plot point, and world setting into a short narrative-ready prompt. The generator:

- Selects one of three micro-templates to structure the prose (scene-first, character lens, or atmospheric shift).
- Samples tone hints from the supplied `voiceHints`, `motifs`, `texture`, and `placeKeywords` arrays when available.
- Applies a lexical polish pass that fixes duplicate determiners, swaps repeated words with light synonyms, collapses extra whitespace, and prevents repeated setting titles at the top of the prompt.
- Supports deterministic output via a numeric `seed`, enabling reproducible prompts for the same inputs.

### Usage example

```ts
import { render_prompt } from 'prompt-core';

const prompt = render_prompt(
  {
    genre: 'Mystery / Thriller',
    voiceHints: ['tight', 'observant'],
    motifs: ['secrets', 'alibis'],
  },
  {
    id: 'plot_secret_past',
    plotPoint: 'Secrets from the Past',
    premise: 'A hidden history resurfaces unexpectedly.',
    conflict: 'The revelation threatens relationships and stability.',
    novelty: 'traditional',
    stakes: 'If the truth spreads, reputations—and livelihoods—will fall.',
  },
  {
    setting: 'Elite University Campus',
    description: 'Ivy-choked halls, whispering libraries, and after-hours societies where ambition outlasts the lights.',
    worldTime: 'Modern',
    scale: 'Community / City',
    worldType: 'Realistic',
    texture: ['hushed', 'shadowed', 'orderly'],
    placeKeywords: ['quad', 'archive', 'faculty row', 'ivy'],
    worldRulesBlurb: 'Status counts as currency; silence costs extra.',
  },
  { seed: 7 },
);
```

The helper returns a natural 2–4 sentence prompt ready to display or store.

## Prompt preset schema

The JSON catalogs were extended with optional descriptive fields to give the generator richer vocabulary:

- **Genres** may now include `voiceHints` and `motifs` arrays alongside existing metadata, providing tonal adjectives and recurring themes.
- **Plot points** optionally expose a `stakes` string for hinting at consequences in the final sentence.
- **World settings** can provide `texture` adjectives, `placeKeywords` for concrete imagery, and a `worldRulesBlurb` summarizing how the location operates.

All new fields are optional; when absent the generator falls back to safe defaults to avoid gaps in the prose. Remember to document further schema changes here as new catalogs or packages join the workspace.
