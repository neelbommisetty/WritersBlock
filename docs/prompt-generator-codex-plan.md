# PromptGenerator Implementation Task List

Execute the following tasks in order to introduce the dedicated `story-prompt-generator` package powered by the new AI libraries while leaving the existing `prompt-core` package untouched.

1. **Create the `@writers-block/story-prompt-generator` package**
   - Scaffold a new workspace under `packages/story-prompt-generator` with its own `package.json`, build config, and README.
   - Ensure the package name, exports, and workspace wiring all reference `@writers-block/story-prompt-generator`.
   - Add the new package to the pnpm workspace configuration and any relevant dependency graphs without altering `prompt-core`.

2. **Audit prompt-core integration points**
   - Review `packages/prompt-core` to understand which pieces will be reused or consumed by the new package.
   - Identify any shared utilities or schemas that should remain in `prompt-core` and be re-exported or imported as needed.

3. **Study AI helper libraries**
   - Inspect `libs/ai-core` and `libs/ai-providers` to locate the router, `callJson`, and model resolution patterns.
   - Note the expected shape of service registration for `service = "promptGen"` and any existing conventions for option overrides.

4. **Create PromptGen schemas**
   - Add a new module under `packages/story-prompt-generator/src/` (e.g., `prompt-generator/schemas.ts`) defining `PromptGenInput` and `PromptGenOutput` with Zod.
   - Export the runtime schemas plus the TypeScript types using `z.infer`.

5. **Validate schema exports**
   - Ensure the new schema module re-exports `PromptGenInput`, `PromptGenOutput`, and their inferred types from the package root `index.ts`.
   - Add unit tests covering valid and invalid payloads for both schemas.

6. **Implement template builder**
   - Introduce a builder function (e.g., `buildPromptInstruction`) that accepts the validated input fields and constructs the instruction text following the specified formatting rules.
   - Keep the function pure and include tests that assert the output string structure (title line, prompt sentences, italicised hint, JSON instruction).

7. **Wire the PromptGenerator service**
   - Create `generatePrompt.ts` that exports an async `generatePrompt(input, options?)`.
   - Validate the incoming payload with `PromptGenInput`, resolve the model from the router with `service = "promptGen"`, and honour `providerOverride` and `temperature` options.
   - Invoke `callJson(model, instruction, PromptGenOutput)` and return the parsed result as `{ title, prompt, hint }`.

8. **Add public export**
   - Update the package entry point to expose `generatePrompt` alongside the schemas and types.
   - Document any new types in the README.

9. **Test coverage**
   - Write Vitest tests that mock the AI call, verify schema validation failures, and assert the service returns the expected object shape.

10. **Changeset entry**
   - Create a `.changeset` file bumping `@writers-block/story-prompt-generator` with a summary of the new PromptGenerator service.

11. **Update developer docs**
    - Extend `packages/story-prompt-generator/README.md` with usage instructions and example code for `generatePrompt`.

Complete all tasks sequentially to deliver the new PromptGenerator feature without modifying `prompt-core`'s existing implementation.
