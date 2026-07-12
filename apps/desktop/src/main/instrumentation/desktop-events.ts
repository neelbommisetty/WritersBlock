import { ProjectIdSchema } from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DesktopErrorSchema } from '../../contracts/desktop-api.js';
import { OnboardingErrorSchema } from '../../contracts/project-onboarding.js';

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

const projectOperation = z.enum(['create', 'open', 'recent']);
const projectRoute = z.enum(['project:create', 'project:open', 'project:recent']);

const ProjectSucceededEventSchema = z
  .object({
    appVersion,
    durationMs,
    event: z.enum([
      'desktop.project.create.succeeded',
      'desktop.project.open.succeeded',
      'desktop.project.recent.succeeded',
    ]),
    method: z.literal('INVOKE'),
    occurredAt,
    operation: projectOperation,
    outcome: z.literal('success'),
    process: z.literal('main'),
    projectId: ProjectIdSchema,
    route: projectRoute,
    schemaVersion: z.literal(1),
  })
  .strict()
  .superRefine((event, context) => {
    if (
      event.event !== `desktop.project.${event.operation}.succeeded` ||
      event.route !== `project:${event.operation}`
    ) {
      context.addIssue({ code: 'custom', message: 'Project operation event mismatch' });
    }
  });

const ProjectFailedEventSchema = z
  .object({
    appVersion,
    durationMs,
    errorCode: OnboardingErrorSchema.shape.code,
    event: z.enum([
      'desktop.project.create.failed',
      'desktop.project.open.failed',
      'desktop.project.recent.failed',
    ]),
    method: z.literal('INVOKE'),
    occurredAt,
    operation: projectOperation,
    outcome: z.literal('failure'),
    process: z.literal('main'),
    projectId: ProjectIdSchema.optional(),
    route: projectRoute,
    schemaVersion: z.literal(1),
  })
  .strict()
  .superRefine((event, context) => {
    if (
      event.event !== `desktop.project.${event.operation}.failed` ||
      event.route !== `project:${event.operation}`
    ) {
      context.addIssue({ code: 'custom', message: 'Project operation event mismatch' });
    }
  });

export const DesktopOperationalEventSchema = z.union([
  StartupSucceededEventSchema,
  StartupFailedEventSchema,
  HealthSucceededEventSchema,
  HealthFailedEventSchema,
  ProjectSucceededEventSchema,
  ProjectFailedEventSchema,
]);

export type DesktopOperationalEvent = z.infer<typeof DesktopOperationalEventSchema>;
