import type { BaseModel } from 'ai-core';

export interface ProviderFactoryOptions {
  /**
   * Optional AbortSignal forwarded to SDK calls so upstream packages can enforce cancellation.
   */
  signal?: AbortSignal;
}

export type ProviderFactory = (options?: ProviderFactoryOptions) => BaseModel;

export interface RegisteredProvider {
  name: string;
  create: ProviderFactory;
  /**
   * Free-form metadata describing the provider (e.g. tags, environment requirements).
   */
  meta?: Record<string, unknown>;
}

export type ProviderRegistry = Map<string, RegisteredProvider>;
