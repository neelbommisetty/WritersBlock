import { createClerkClient, type ClerkClient } from '@clerk/clerk-sdk-node';

let cachedClient: ClerkClient | null = null;

const resolveSecretKey = (): string => {
  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    throw new Error('CLERK_SECRET_KEY environment variable is required to use Clerk authentication.');
  }

  return secretKey;
};

const resolvePublishableKey = (): string => {
  const publishableKey = process.env.CLERK_PUBLISHABLE_KEY;
  if (!publishableKey) {
    throw new Error(
      'CLERK_PUBLISHABLE_KEY environment variable is required to use Clerk authentication middleware.',
    );
  }

  return publishableKey;
};

export const getClerkClient = (): ClerkClient => {
  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createClerkClient({ secretKey: resolveSecretKey() });
  return cachedClient;
};

export const getClerkMiddlewareConfig = () => ({
  secretKey: resolveSecretKey(),
  publishableKey: resolvePublishableKey(),
});

export const getClerkJwtTemplateName = (): string | undefined => process.env.CLERK_JWT_TEMPLATE_NAME;
