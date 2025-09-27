import type { User } from '@prisma/client';
import type { SupabaseUser } from '../auth/supabase';

export type AuthenticatedUser = User & {
  supabase: SupabaseUser;
};
