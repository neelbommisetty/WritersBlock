# WritersBlock

This repository has been reset to a clean slate so new work can begin from scratch.

## Prompt seed data

Prompt catalogs live under [`data/presets/`](data/presets/) and are organized into separate JSON files so each collection can grow independently. The initial datasets are:

- [`genres.json`](data/presets/genres.json) – contains a `genres` array of high-level genres, each with `id`, `name`, `description`, and optional `subgenres` for extra specificity.
- [`plot-points.json`](data/presets/plot-points.json) – exposes a `plotPoints` array of prompt beats with `id`, `plotPoint`, `premise`, `conflict`, and `novelty` fields for balancing familiar and experimental hooks.
- [`world-settings.json`](data/presets/world-settings.json) – lists `worldSettings` entries describing settings and tonal anchors. Each entry includes an `id`, `name`, `description`, and metadata fields such as `worldTime`, `scale`, `worldType`, and `novelty` so future customizations can layer on additional context without breaking consumers.

Each catalog file wraps its entries in a single top-level object so future metadata (like filters) can be layered on without breaking consumers. Keep the schema lightweight and extend it cautiously so downstream services remain easy to maintain.
