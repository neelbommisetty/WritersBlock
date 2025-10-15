/* eslint-disable */
// This file is a lightweight stand-in for Convex's generated API bindings.
// It exists so the repository can compile in environments where `convex dev`
// isn't available. When running the real Convex CLI this file will be
// overwritten with the fully-typed bindings.

import type { FunctionReference } from 'convex/server';

export const api = {
  promptStates: {
    getCurrentState: 'promptStates:getCurrentState' as unknown as FunctionReference<'query', 'public'>,
    saveSelection: 'promptStates:saveSelection' as unknown as FunctionReference<'mutation', 'public'>,
  },
  promptHistory: {
    recordPromptResult: 'promptHistory:recordPromptResult' as unknown as FunctionReference<'mutation', 'public'>,
  },
  http: {},
} as const;

export const internal = {
  promptStates: {},
  promptHistory: {},
} as const;
