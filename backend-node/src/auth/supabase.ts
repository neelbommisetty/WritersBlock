import { createRemoteJWKSet, jwtVerify, JWTPayload } from 'jose';
import { env } from '../config/env';

const jwks = createRemoteJWKSet(new URL(env.SUPABASE_JWKS_URL));

export interface SupabaseJwtPayload extends JWTPayload {
  sub: string;
  email?: string;
  role?: string;
  app_metadata?: Record<string, unknown>;
  user_metadata?: Record<string, unknown>;
}

export interface SupabaseUser {
  id: string;
  email: string | null;
  role: string | null;
  appMetadata: Record<string, unknown>;
  userMetadata: Record<string, unknown>;
}

export async function verifySupabaseToken(token: string): Promise<SupabaseUser> {
  const { payload } = await jwtVerify<SupabaseJwtPayload>(token, jwks, {
    audience: env.SUPABASE_JWT_AUDIENCE,
    issuer: env.SUPABASE_JWT_ISSUER
  });

  if (!payload.sub) {
    throw new Error('Token payload missing subject');
  }

  return {
    id: payload.sub,
    email: payload.email ?? null,
    role: payload.role ?? null,
    appMetadata: (payload.app_metadata as Record<string, unknown> | undefined) ?? {},
    userMetadata: (payload.user_metadata as Record<string, unknown> | undefined) ?? {}
  };
}
