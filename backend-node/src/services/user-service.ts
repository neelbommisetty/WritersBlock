import { prisma } from '../prisma';
import type { SupabaseUser } from '../auth/supabase';

export async function ensureUserRecord(user: SupabaseUser) {
  return prisma.user.upsert({
    where: { id: user.id },
    update: {
      email: user.email ?? undefined,
      displayName: typeof user.userMetadata['full_name'] === 'string' ? (user.userMetadata['full_name'] as string) : undefined
    },
    create: {
      id: user.id,
      email: user.email ?? null,
      displayName: typeof user.userMetadata['full_name'] === 'string' ? (user.userMetadata['full_name'] as string) : null
    }
  });
}
