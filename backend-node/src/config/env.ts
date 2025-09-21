import { config } from 'dotenv';
import { z } from 'zod';

config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  SUPABASE_JWKS_URL: z.string().url('SUPABASE_JWKS_URL must be a valid URL'),
  SUPABASE_JWT_AUDIENCE: z.string().min(1, 'SUPABASE_JWT_AUDIENCE is required'),
  SUPABASE_JWT_ISSUER: z.string().min(1, 'SUPABASE_JWT_ISSUER is required')
});

export const env = envSchema.parse(process.env);
