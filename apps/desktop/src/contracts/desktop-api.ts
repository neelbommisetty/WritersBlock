import { z } from 'zod';

export const DESKTOP_PROTOCOL_VERSION = 1 as const;

export const DESKTOP_CHANNELS = {
  health: 'app:health',
  lifecycleStatus: 'app:lifecycle-status',
} as const;

const RequestIdSchema = z.uuid();
const ProtocolVersionSchema = z.literal(DESKTOP_PROTOCOL_VERSION);

export const HealthRequestSchema = z
  .object({
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

export const HealthResponseSchema = z
  .object({
    appVersion: z.string().trim().min(1).max(64),
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
    status: z.literal('ok'),
  })
  .strict();

export const DesktopErrorSchema = z
  .object({
    code: z.enum(['INVALID_REQUEST', 'UNAUTHORIZED_SENDER', 'INVALID_RESPONSE', 'INTERNAL_ERROR']),
    message: z.string().trim().min(1).max(160),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

export const HealthResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      value: HealthResponseSchema,
    })
    .strict(),
  z
    .object({
      error: DesktopErrorSchema,
      ok: z.literal(false),
    })
    .strict(),
]);

export const LifecycleStatusEventSchema = z
  .object({
    occurredAt: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    protocolVersion: ProtocolVersionSchema,
    status: z.enum(['ready', 'closing']),
  })
  .strict();

export type HealthRequest = z.infer<typeof HealthRequestSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type DesktopError = z.infer<typeof DesktopErrorSchema>;
export type HealthResult = z.infer<typeof HealthResultSchema>;
export type LifecycleStatusEvent = z.infer<typeof LifecycleStatusEventSchema>;

export interface DesktopApi {
  health(request: HealthRequest): Promise<HealthResult>;
  onLifecycleStatus(listener: (event: LifecycleStatusEvent) => void): () => void;
}
