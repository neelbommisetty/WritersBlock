---
"@writers-block/web": patch
---

Implement session management and autosave functionality for Story Forge workspace. Add session ID generation, URL persistence, session loading, editor content hydration, and debounced autosave (5s) with retry logic and status indicators. Extract autosave logic into reusable `useAutosave` hook and move utilities to `components/story-forge/utils.ts`.

