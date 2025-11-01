---
"@writers-block/api": patch
"@writers-block/web": patch
---

Integrate story evaluation service into Story Forge UI. Add evaluation endpoint proxy route, client utility function, evaluation results display component with adherence breakdown and next-step suggestions, and wire PostHog analytics. Update session response to include current evaluation data. Create local evaluation types and constants to avoid bundling server-side dependencies in the browser bundle.

