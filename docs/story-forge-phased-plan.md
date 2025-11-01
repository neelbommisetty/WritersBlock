# Story Forge Workflow Phased Plan

## Progress Notes

- ✅ TipTap-based `StoryForgeEditor` UI scaffolded (`apps/web/components/story-forge-editor.tsx`) with formatting toolbar, undo/redo, placeholder copy, character counting, and extended formatting controls (paragraph reset, additional headings, underline, strike, inline code, divider).
- ✅ Editor integrated into the Story Spark workspace, loading spark context from history/API, adapting placeholder/hint messaging, and instrumented with PostHog "editor started" tracking (`apps/web/components/story-forge-workspace.tsx`).
- ✅ Story Forge drafting view features context cards for genre, plot point, and world setting, plus quick navigation back to the generator when no spark is selected.
- ✅ Phase 1 API foundation: `GET /sessions/:sessionId` endpoint implemented for session loading with PostHog analytics.
- ✅ Phase 1 Session Management: Session ID generation, URL persistence, session creation/loading, and editor content hydration implemented.
- ✅ Phase 1 Autosave: Debounced autosave (5s) with retry logic, status messages ("Saved at" indicator), error handling, and PostHog tracking implemented. Code simplified by extracting `useAutosave` hook and utilities to `components/story-forge/hooks/useAutosave.ts` and `components/story-forge/utils.ts`.
- ⏳ Outstanding for Phase 1: Wire evaluation flows (Evaluate button, adherence toggle, results rendering) and emit evaluation analytics events.

## Phase 1 – Session Foundations & Evaluation MVP

### API

- ✅ Introduce `writingSessions` persistence keyed by `sessionId` / `userId`, with optional `promptId`, `status`, `includePromptAdherence`, TipTap JSON payload, plain text snapshot, `currentEvaluationId`, and timestamps. (Schema exists in Prisma, implementation complete)
- ✅ Add `GET /sessions/:sessionId` endpoint for loading existing sessions with storySparkHistory and currentEvaluation data, including PostHog analytics (`session.load_succeeded`, `session.load_invalid`, `session.load_not_found`, `session.load_failure`).
- ✅ Add `PATCH /sessions/:id` for autosave writes, persisting the adherence toggle and emitting PostHog events (`route`, `method`, `durationMs`, `sessionId`, `promptId`, `adherenceMode`). (Implementation complete)
- ✅ Create `writingSessionEvaluations` to hold the latest evaluation payloads (overall score, pillar breakdown, rationale, response metadata). (Schema exists)
- ✅ Proxy evaluation requests from the UI to the new story-evaluation service endpoints, storing the latest result reference on the session. (`POST /sessions/:sessionId/evaluations` implemented)

### Web

- ✅ Build the Story Spark workspace with prompt context sidebar and a shadcn-themed TipTap rich text editor configured for Story Forge drafting. (Implementation complete)
- ✅ Implement session management: Session ID generation and URL persistence, session creation on mount, loading existing sessions via `GET /sessions/:sessionId`, and editor content hydration from saved sessions.
- ✅ Implement autosave (debounced ~5 s) with inline "Saved at" indicator, optimistic updates, retry with exponential backoff, and error handling with retry button. Code organized into `useAutosave` hook (`components/story-forge/hooks/useAutosave.ts`) for reusability. PostHog analytics emit `story_forge.autosave.success` and `story_forge.autosave.failure` events.
- ✅ Extract utilities: Created `components/story-forge/utils.ts` for session ID generation, API fetching (`fetchSparkForHistory`, `fetchSession`), and label resolution helpers (`resolvePlotPointLabel`, `resolveWorldLabel`).
- ⏳ Wire the Evaluate button to sequentially call adherence and next-step services, respecting the "Include prompt alignment" toggle (default on).
- ⏳ Render the latest evaluation inline: score badge with quick rationale or `null` state copy when adherence is skipped, plus suggestion chips for next steps.
- ⏳ Capture analytics for evaluation start/completion, adherence toggle changes, and suggestion interactions.

### Story-Evaluation Service

- Stand up the service contract with two endpoints: `POST /ai/evaluate-adherence` (three-pillar rubric, weights 0.4/0.35/0.25, statuses `worksWell|partially|missing`) and `POST /ai/brainstorm-next-steps`.
- Implement superficial adherence scoring that maps statuses to {1, 0.6, 0.2}, rolls them into a 0–10 score, returns per-pillar rationales, and emits +1 tips for non-`worksWell` pillars or positive reinforcement when all pillars pass.
- Deliver next-step suggestions drawn from the agreed buckets (`refine the draft`, `build characters`, `world building`, `build on plot`, `define stakes & conflict`, `outline the story`, `write the story`), adapting output when adherence is disabled or no prompt is linked.

## Phase 2 – Manual Versioning & History UX

### API

- Add `sessionVersions` captured only on explicit "Save draft," storing `sessionVersionId`, `versionNumber`, payload snapshot, optional linked `evaluationId`, and retention policy (e.g., rolling 20 versions).
- Expose `POST /sessions/:id/versions`, `GET /sessions/:id/versions`, and a rollback handler that clones a selected version back into the live session while updating `currentVersionId`.
- Extend `writingSessionEvaluations` with `sessionVersionId` to preserve historical feedback; expose `GET /sessions/:id/evaluations` for the UI history drawer.
- Ensure analytics cover manual saves, version restores, and evaluation history fetches.

### Web

- Surface a "Save draft" control that always creates a manual version, provides confirmation feedback, and resets the autosave timer.
- Implement a version history drawer with timestamped entries, manual-vs-auto badges, score chips, preview mode, and "Restore this version" support that rolls a copy into the live session.
- Add a "Previous evaluations" drawer showing timestamped results, pillar status badges, and links to associated versions when available.
- Guard restores with confirmation modals and offer diff/preview before overwrite.

### Story-Evaluation Service

- Accept `sessionVersionId` in adherence/next-step requests when provided so responses are traceable to saved drafts.
- Persist emitted tips, pillar statuses, and suggestion categories to support the new history views.
- Validate payload size and short/empty drafts, returning `score: null` plus guidance when content is insufficient.

## Phase 3 – Resilience, Preferences & Analytics Depth

### API

- Add adherence preference hydration per user/session so future sessions remember default toggle choices.
- Implement retention maintenance for versions/evaluations (soft-delete beyond quota, audit metadata), and ensure rollback actions audit who/when.
- Optimize evaluation proxying with caching or deduplication (skip re-scoring identical Story Forge drafts) and emit richer analytics (latency buckets, error taxonomy).

### Web

- Persist adherence toggle preference per session (and optional global default), restoring it on reload.
- Add offline safeguards: cache unsaved editor content locally, reconcile on reconnect, and surface conflict resolution UI when server data is newer.
- Visualize score trajectory (sparkline or history list) and highlight crossings of key thresholds (e.g., adherence ≥ 8) to encourage iteration.

### Story-Evaluation Service

- Support per-prompt weight overrides for the three pillars and expose configuration hooks for future personalization factors.
- Enhance suggestion generation with contextual phrasing (prompt-aware vs. free-form mode) and capture telemetry on category usage/success.
- Instrument success/failure events with detailed timings and model metadata to monitor quality and cost over time.
