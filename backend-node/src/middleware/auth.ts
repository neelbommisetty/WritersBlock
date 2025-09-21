import type { NextFunction, Request, Response } from 'express';
import { verifySupabaseToken } from '../auth/supabase';
import { ensureUserRecord } from '../services/user-service';

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const header = req.header('authorization');

  if (!header || !header.toLowerCase().startsWith('bearer ')) {
    res.status(401).json({ error: 'Missing or invalid Authorization header' });
    return;
  }

  const token = header.slice('bearer '.length).trim();

  try {
    const user = await verifySupabaseToken(token);
    await ensureUserRecord(user);
    req.user = user;
    next();
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to authenticate';
    res.status(401).json({ error: message });
  }
}
