import { createClerkClient, type ClerkClient } from '@clerk/clerk-sdk-node';
import { getAuth } from '@hono/clerk-auth';
import type { Context } from 'hono';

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

export const formatErrorResponse = (code: string, message: string) => ({
  error: { code, message },
});

type AuthObject = NonNullable<Awaited<ReturnType<typeof getAuth>>>;

export const requireAuth = async (
  c: Context,
): Promise<Response | AuthObject> => {
  const auth = await getAuth(c);

  if (!auth || !auth.userId) {
    const status = auth ? 403 : 401;
    const code = status === 401 ? 'UNAUTHENTICATED' : 'FORBIDDEN';
    const message =
      status === 401
        ? 'You must sign in to access this resource.'
        : 'You are not allowed to access this resource.';

    return c.json(formatErrorResponse(code, message), status);
  }

  return auth;
};
