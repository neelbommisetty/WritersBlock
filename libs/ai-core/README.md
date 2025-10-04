# ai-core

Shared contracts and helpers for integrating large language models (LLMs) into the WritersBlock workspace. The package keeps the
LLM surface area lightweight so higher-level packages can bring their own model clients while still benefiting from consistent
error handling and JSON tooling.

## BaseModel contract

At the heart of the library is the [`BaseModel`](./src/core.ts) interface. Every concrete model adapter must expose:

- `name`: a human-friendly identifier used for logging and error messages.
- `caps`: a [`ModelCapabilities`](./src/core.ts) object that lists the supported call `modes` (currently `"text"` or `"json"`). The capabilities bag also carries optional metadata so callers can make smarter routing decisions:
  - `supportsJson` – hints whether the provider has reliable JSON tooling (in addition to declaring the `"json"` mode).
  - `maxOutputTokens` – the rough upper bound of tokens a single completion can emit.
  - `contextWindow` – the total token window the model accepts (prompt + output).
  - `costTier` – a free-form label describing the relative operating cost (e.g. `"economy"`, `"standard"`, `"premium"`).
  - `tags` – arbitrary descriptors such as domain strengths or safety guarantees.
- `call(input)`: an async method that accepts a [`ModelCallInput`](./src/core.ts) and resolves to a [`ModelCallOutput`](./src/core.ts).

```ts
import type { BaseModel, ModelCallInput, ModelCallOutput } from 'ai-core';

class MyModel implements BaseModel {
  readonly name = 'my-llm';
  readonly caps = { modes: ['text', 'json'] } as const;

  async call(input: ModelCallInput): Promise<ModelCallOutput> {
    const response = await myClient.generate({
      prompt: input.prompt,
      mode: input.mode ?? 'text',
      schema: input.jsonSchema,
      signal: input.signal,
    });

    return { text: response.text };
  }
}
```

Adapters can ignore unsupported modes by omitting them from `caps.modes`. Higher-level helpers such as `callJson` (documented below)
will guard against invoking a model in an unsupported mode.

## Middleware pipeline

`ai-core` supplies composable middleware to decorate model calls without changing their implementations. Use [`applyMiddleware`](./src/middleware.ts)
with one or more middleware factories to produce a wrapped model that still conforms to `BaseModel`:

```ts
import { applyMiddleware, withLogging, withRetry, withTimeout } from 'ai-core';

const modelWithGuards = applyMiddleware(
  myModel,
  withLogging(),
  withRetry({ retries: 3, delayMs: 250 }),
  withTimeout(10_000),
);

await modelWithGuards.call({ prompt: '...' });
```

Available middleware includes:

- `withRetry` – retries failed calls with optional delay and custom retry logic.
- `withTimeout` – rejects calls that exceed a configurable duration by throwing a `TimeoutError`.
- `withLogging` – emits lifecycle events to `console.info` / `console.error` or an injected logger.

Middleware wraps the model's `call` method, so it automatically applies to any helper built on top of the base contract.

## JSON workflows with Zod

When an LLM can honour structured responses, [`callJson`](./src/json.ts) bridges Zod schemas to the model's JSON mode:

1. Accepts a `schema` alongside the prompt and converts it to a JSON Schema using [`zodToJsonSchema`](https://github.com/StefanTerdell/zod-to-json-schema).
2. Ensures the target model advertises support for the `"json"` mode via `model.caps.modes`.
3. Invokes `model.call` with `mode: 'json'` and the generated `jsonSchema`.
4. Parses the text response as JSON and validates it against the original Zod schema. Validation errors bubble up, giving callers precise feedback.

```ts
import { callJson } from 'ai-core';
import { z } from 'zod';

const schema = z.object({ title: z.string(), beats: z.array(z.string()) });

const payload = await callJson(myModel, {
  prompt: 'Outline a three-beat mystery premise.',
  schema,
});

// payload: { title: string; beats: string[] }
```

Because the helper enforces both JSON parsing and Zod validation, downstream packages can trust the inferred TypeScript type from the schema
without writing extra runtime guards.
