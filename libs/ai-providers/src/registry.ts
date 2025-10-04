import type { ProviderFactory, ProviderRegistry, RegisteredProvider } from './types.js';

const providers: ProviderRegistry = new Map();

export const registerProvider = (registration: RegisteredProvider): void => {
  providers.set(registration.name, registration);
};

export const getProvider = (name: string): RegisteredProvider | undefined => providers.get(name);

export const createModelFromProvider = (
  name: string,
  options?: Parameters<ProviderFactory>[0],
) => {
  const entry = providers.get(name);

  if (!entry) {
    throw new Error(`Provider \"${name}\" has not been registered.`);
  }

  return entry.create(options);
};

export const listProviders = (): RegisteredProvider[] => Array.from(providers.values());
