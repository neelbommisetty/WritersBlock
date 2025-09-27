import type { NextFunction, Request, Response } from 'express';
import { verifySupabaseToken } from '../auth/supabase';
import { ensureUserRecord } from '../services/user-service';
import type { AuthenticatedUser } from '../types/authenticated-user';

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authorizationHeader = req.header('authorization');
  const tokenHeader = authorizationHeader ?? req.header('x-auth-token');

  if (!tokenHeader) {
    res.status(401).json({ error: 'Missing or invalid authorization token' });
    return;
  }

  const token = tokenHeader.toLowerCase().startsWith('bearer ')
    ? tokenHeader.slice('bearer '.length).trim()
    : tokenHeader.trim();

  try {
    const user = await verifySupabaseToken(token);
    const record = await ensureUserRecord(user);
    const authenticatedUser: AuthenticatedUser = {
      ...record,
      supabase: user
    };
    req.user = authenticatedUser;
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to authenticate';
    res.status(401).json({ error: message });
  }
}
