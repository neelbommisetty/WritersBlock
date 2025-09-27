import type { User } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../prisma';
import type { AuthenticatedUser } from '../types/authenticated-user';

const userSettingsSchema = z.object({
  allow_nsfw: z.boolean().optional()
});

export const authRouter = Router();

function toUserResponse(user: AuthenticatedUser) {
  return {
    id: user.id,
    email: user.email ?? '',
    display_name: user.displayName ?? '',
    language: user.language,
    reputation: user.reputation,
    allow_nsfw: user.allowNsfw,
    nsfw_confirmed_at: user.nsfwConfirmedAt ? user.nsfwConfirmedAt.toISOString() : null,
    created_at: user.createdAt.toISOString()
  };
}

authRouter.get('/me', (req, res) => {
  const user = req.user;

  if (!user) {
    res.status(500).json({ error: 'Authenticated user not found on request object' });
    return;
  }

  res.json(toUserResponse(user));
});

authRouter.patch('/me/settings', async (req, res) => {
  const user = req.user;

  if (!user) {
    res.status(500).json({ error: 'Authenticated user not found on request object' });
    return;
  }

  const parsed = userSettingsSchema.safeParse(req.body ?? {});

  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => issue.message).join(', ') || 'Invalid request body';
    res.status(400).json({ error: message });
    return;
  }

  const { allow_nsfw } = parsed.data;

  const updates: Partial<Pick<User, 'allowNsfw' | 'nsfwConfirmedAt'>> = {};

  if (allow_nsfw !== undefined && allow_nsfw !== user.allowNsfw) {
    updates.allowNsfw = allow_nsfw;
    if (allow_nsfw) {
      updates.nsfwConfirmedAt = new Date();
    }
  }

  let nextUser: AuthenticatedUser = user;

  if (Object.keys(updates).length > 0) {
    const record = await prisma.user.update({
      where: { id: user.id },
      data: updates
    });
    nextUser = {
      ...record,
      supabase: user.supabase
    };
    req.user = nextUser;
  }

  res.json(toUserResponse(nextUser));
});
