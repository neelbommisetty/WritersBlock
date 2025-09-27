import type { User } from '@prisma/client';
import { prisma } from '../prisma';
import type { SupabaseUser } from '../auth/supabase';

function coerceString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function coerceBoolean(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') {
    return value;
  }

  if (typeof value === 'string') {
    if (value.toLowerCase() === 'true') {
      return true;
    }
    if (value.toLowerCase() === 'false') {
      return false;
    }
  }

  return undefined;
}

function coerceNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }

  return undefined;
}

function coerceDate(value: unknown): Date | undefined {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) {
    return value;
  }

  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.valueOf())) {
      return parsed;
    }
  }

  return undefined;
}

function extractMetadataValue<T>(
  user: SupabaseUser,
  key: string,
  parser: (value: unknown) => T | undefined
): T | undefined {
  const sources = [user.userMetadata ?? {}, user.appMetadata ?? {}];

  for (const source of sources) {
    if (Object.prototype.hasOwnProperty.call(source, key)) {
      const value = parser(source[key]);
      if (value !== undefined) {
        return value;
      }
    }
  }

  return undefined;
}

export async function ensureUserRecord(user: SupabaseUser): Promise<User> {
  const displayName =
    coerceString(user.userMetadata['full_name']) ??
    coerceString(user.userMetadata['display_name']) ??
    coerceString(user.userMetadata['name']);

  const language =
    extractMetadataValue(user, 'language', coerceString) ??
    (typeof user.userMetadata['preferred_language'] === 'string'
      ? coerceString(user.userMetadata['preferred_language'])
      : undefined);

  const allowNsfw = extractMetadataValue(user, 'allow_nsfw', coerceBoolean);
  const nsfwConfirmedAt = extractMetadataValue(user, 'nsfw_confirmed_at', coerceDate);
  const reputation = extractMetadataValue(user, 'reputation', coerceNumber);

  const record = await prisma.user.upsert({
    where: { id: user.id },
    update: {
      email: user.email ?? undefined,
      displayName: displayName,
      language: language,
      allowNsfw: allowNsfw,
      nsfwConfirmedAt: nsfwConfirmedAt,
      reputation: reputation
    },
    create: {
      id: user.id,
      email: user.email ?? null,
      displayName: displayName ?? null,
      language: language ?? 'en',
      allowNsfw: allowNsfw ?? false,
      nsfwConfirmedAt: nsfwConfirmedAt ?? null,
      reputation: reputation ?? 0
    }
  });

  return record;
}
