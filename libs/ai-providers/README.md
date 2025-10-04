# ai-providers

Foundational provider adapters for the WritersBlock workspace. The package focuses on bridging vendor SDKs (OpenAI, Anthropic,
and future providers) to the lightweight contracts defined in [`ai-core`](../ai-core/README.md). All helpers are intentionally
minimal so downstream packages can extend behaviour without inheriting runtime coupling to a specific provider.

## Goals

- Normalise SDK configuration (API keys, base URLs, custom HTTP clients) into predictable factory options.
- Produce `BaseModel` instances from `ai-core` so higher-level packages can work with a consistent interface.
- Centralise common provider concerns such as request retries, telemetry hooks, or safety filters.

The current implementation only ships scaffolding so new adapters can be filled in incrementally. Factories return descriptive
errors until real integrations are added, keeping the package buildable and testable while feature work is in progress.

## Usage outline

```ts
import { createOpenAIProvider, registerProvider } from 'ai-providers';

const provider = createOpenAIProvider({ apiKey: process.env.OPENAI_API_KEY! });
registerProvider(provider);
```

Adapters should be lightweight wrappers that construct a `BaseModel` while delegating shared middleware, retries, or logging to
`ai-core` utilities.
