import { config } from 'dotenv';
import { z } from 'zod';

config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  SUPABASE_JWKS_URL: z.string().url('SUPABASE_JWKS_URL must be a valid URL'),
  SUPABASE_JWT_AUDIENCE: z.string().min(1, 'SUPABASE_JWT_AUDIENCE is required'),
  SUPABASE_JWT_ISSUER: z.string().min(1, 'SUPABASE_JWT_ISSUER is required'),
  AI_SERVICE_URL: z.string().url('AI_SERVICE_URL must be a valid URL').optional(),
  AI_SERVICE_API_KEY: z.string().optional(),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(10000)
});

export const env = envSchema.parse(process.env);
