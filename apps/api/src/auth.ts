import { createClerkClient, type ClerkClient } from '@clerk/clerk-sdk-node';

let cachedClient: ClerkClient | null = null;

const resolveClerkSecretKey = (): string => {
  const secretKey = process.env.CLERK_SECRET_KEY?.trim();

  if (!secretKey) {
    throw new Error('Missing CLERK_SECRET_KEY environment variable.');
  }

  return secretKey;
};

export const getClerkClient = (): ClerkClient => {
  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createClerkClient({ secretKey: resolveClerkSecretKey() });
  return cachedClient;
};

export const resetClerkClient = (): void => {
  cachedClient = null;
};
