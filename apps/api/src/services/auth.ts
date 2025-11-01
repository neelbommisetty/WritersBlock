import type { Context } from 'hono';
import { getAuth } from '@hono/clerk-auth';
import { formatErrorResponse } from './utils.js';

export type AuthCheckResult = { response: Response } | { userId: string };

export const respondUnauthenticated = (c: Context): Response =>
  c.json(
    formatErrorResponse('UNAUTHENTICATED', 'Sign-in is required to access this resource.'),
    401,
  );

export const respondForbidden = (c: Context): Response =>
  c.json(
    formatErrorResponse(
      'FORBIDDEN',
      'The current session is missing the permissions required to access this resource.',
    ),
    403,
  );

export const ensureAuthenticated = (c: Context): AuthCheckResult => {
  const auth = getAuth(c);
  if (!auth) {
    return { response: respondUnauthenticated(c) };
  }

  const userId = auth.userId;
  if (!userId) {
    return { response: respondForbidden(c) };
  }

  c.set('userId', userId);
  return { userId };
};

