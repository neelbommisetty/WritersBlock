# @writers-block/ai-providers

Foundational provider adapters and routing utilities for the WritersBlock workspace. The
package bridges vendor SDKs (OpenAI, Anthropic, and future providers) to the lightweight
contracts defined in [`@writers-block/ai-core`](../ai-core/README.md) so every service can work with
`BaseModel` instances instead of bespoke client wrappers.

## Purpose

- Normalise SDK configuration (API keys, base URLs, retry policies) into predictable factory
  options.
- Publish metadata-rich `ModelDefinition` entries that describe each model's capabilities and
  cost tier.
- Provide a shared registry and router so higher-level packages can declare their model needs
  without hardcoding provider-specific logic.

## Configuring providers

The package exposes helpers such as `setOpenAIDefaults` and `setAnthropicDefaults` for supplying
API keys, base URLs, retry policies, or mocked SDK clients. Call these during your application
bootstrap to centralise configuration and avoid passing credentials throughout your codebase.

For example:

```ts
import { createOpenAIModel, setOpenAIDefaults } from '@writers-block/ai-providers';

setOpenAIDefaults({ apiKey: process.env.OPENAI_API_KEY! });

const model = createOpenAIModel('gpt-5-mini');
```

You can override credentials or inject mocked clients for individual factories by passing `apiKey`
or `client` directly through the factory options, even after calling the defaults helpers.

## Adapter factories

Every provider exposes a `create<Model>Model` helper that returns a concrete `BaseModel` ready to
call:

```ts
import { createOpenAIModel, createAnthropicModel } from '@writers-block/ai-providers';

const textModel = createOpenAIModel('gpt-5-mini');
const jsonModel = createAnthropicModel('claude-3-5-haiku-latest', { supportsJson: true });
```

Factory arguments accept optional overrides to tune metadata (context window, `costTier`,
`tags`, supported modes) and to supply custom SDK clients or options. Each adapter validates the
requested mode before issuing SDK calls and converts response payloads back into the
`ModelCallOutput` shape from `@writers-block/ai-core`.

## Model registry

`@writers-block/ai-providers` exports a `ModelRegistry` singleton (`modelRegistry`) that stores
`ModelDefinition` entries. Definitions bundle a factory with metadata describing the model key,
label, provider, capability fields, and release stage. Helper functions register a curated set of
defaults when the module loads:

- `registerDefaultOpenAIModels()` adds the GPT-5 Mini, GPT-5, GPT-5 Pro, GPT-4.1 Mini, GPT-4o Mini, and GPT-4o definitions.
- `registerDefaultAnthropicModels()` adds the Claude 3.5 Haiku, Claude 3.7 Sonnet, and Claude 4 Sonnet definitions.

You can register custom models at start-up:

```ts
import { CostTier, ProviderId, createOpenAIModel, modelRegistry } from '@writers-block/ai-providers';

modelRegistry.register({
  create: (options) =>
    createOpenAIModel(
      'gpt-5',
      { costTier: CostTier.Premium, supportsJson: true },
      options,
    ),
  metadata: {
    key: 'openai.gpt-5-custom',
    providerId: ProviderId.OpenAI,
    label: 'OpenAI GPT-5 (custom limits)',
    modes: ['text', 'json'],
    supportsJson: true,
    costTier: CostTier.Premium,
  },
});
```

Registry lookups return either metadata (`getMetadata`, `listMetadata`) or fully-instantiated
models via `create` so downstream packages can bind routes without needing to know how the model
is constructed.

## Routing models

The [`ModelRouter`](./src/router.ts) consumes the registry and exposes
`registerServiceRoute(serviceName, config)` plus `getModelFor(serviceName, overrideKey?)`. Route
configs determine how a service should select a model at call time:

- `static` – always resolve the same model key.
- `failover` – try models in order until one succeeds, deriving shared capability metadata (token
  limits, supported modes) for the virtual route.
- `round_robin` – cycle through a list of model keys for load distribution.
- `capability` – filter the registry by metadata and pick the cheapest (by `costTier`) matching
  model, optionally narrowing the candidate set first.

Middleware options (`retry`, `logging`) apply `@writers-block/ai-core`'s `withRetry` and `withLogging` wrappers to
whatever concrete model the router returns.

```ts
import { CostTier, getModelFor, registerServiceRoute } from '@writers-block/ai-providers';

registerServiceRoute('storyGenerator', {
  strategy: 'capability',
  filter: (meta) =>
    meta.supportsJson === true &&
    (meta.costTier === CostTier.Economy || meta.costTier === CostTier.Standard),
  logging: { service: 'story-generator' },
});

const model = getModelFor('storyGenerator');
const response = await model.call({ prompt: 'Generate a JSON outline…', mode: 'json' });
```

## Default `promptGen` route

At module load, the router seeds a `promptGen` route with a failover strategy pointing at the
OpenAI `gpt-5-mini` model first and Claude 3.5 Haiku as a backup. Services that only need the
workspace defaults can simply call:

```ts
import { getModelFor } from '@writers-block/ai-providers';

const model = getModelFor('promptGen');
```

Override the behaviour by registering your own route during service start-up (call
`registerServiceRoute('promptGen', …)` before the first lookup) or by passing an override model key
into `getModelFor('promptGen', 'anthropic.claude-4-sonnet-latest')` or
`getModelFor('promptGen', 'openai.gpt-5-pro')` when executing a request to opt into premium Claude
Sonnet 4 or GPT-5 tiers.
