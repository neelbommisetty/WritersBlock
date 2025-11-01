---
"@writers-block/api": patch
---

Add GET /sessions/:sessionId endpoint for loading existing writing sessions with storySparkHistory and currentEvaluation data. Includes PostHog analytics events: session.load_succeeded, session.load_invalid, session.load_not_found, and session.load_failure.

