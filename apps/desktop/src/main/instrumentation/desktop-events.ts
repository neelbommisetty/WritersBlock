import { z } from 'zod';

import { DesktopErrorSchema } from '../../contracts/desktop-api.js';

const durationMs = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const occurredAt = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const appVersion = z.string().trim().min(1).max(64);

const StartupSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.startup.succeeded'),
    method: z.literal('BOOT'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('desktop:startup'),
    schemaVersion: z.literal(1),
  })
  .strict();

const StartupFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: z.literal('STARTUP_FAILED'),
    event: z.literal('desktop.startup.failed'),
    method: z.literal('BOOT'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('desktop:startup'),
    schemaVersion: z.literal(1),
  })
  .strict();

const HealthSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.literal('desktop.health.succeeded'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('success'),
    process: z.literal('main'),
    route: z.literal('app:health'),
    schemaVersion: z.literal(1),
  })
  .strict();

const HealthFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: DesktopErrorSchema.shape.code,
    event: z.literal('desktop.health.failed'),
    method: z.literal('INVOKE'),
    occurredAt,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    route: z.literal('app:health'),
    schemaVersion: z.literal(1),
  })
  .strict();

export const DesktopOperationalEventSchema = z.discriminatedUnion('event', [
  StartupSucceededEventSchema,
  StartupFailedEventSchema,
  HealthSucceededEventSchema,
  HealthFailedEventSchema,
]);

export type DesktopOperationalEvent = z.infer<typeof DesktopOperationalEventSchema>;
