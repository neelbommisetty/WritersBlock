import { randomUUID } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  DESKTOP_PROTOCOL_VERSION,
  DesktopErrorSchema,
  HealthRequestSchema,
  HealthResponseSchema,
  HealthResultSchema,
  LifecycleStatusEventSchema,
} from '../../src/contracts/desktop-api.js';

describe('desktop IPC contracts', () => {
  it('round-trips valid payloads through JSON', () => {
    const requestId = randomUUID();
    const payloads = [
      [HealthRequestSchema, { protocolVersion: DESKTOP_PROTOCOL_VERSION, requestId }],
      [
        HealthResponseSchema,
        {
          appVersion: '0.1.0',
          protocolVersion: DESKTOP_PROTOCOL_VERSION,
          requestId,
          status: 'ok',
        },
      ],
      [
        HealthResultSchema,
        {
          ok: false,
          error: { code: 'INTERNAL_ERROR', message: 'A safe message.', requestId },
        },
      ],
      [
        LifecycleStatusEventSchema,
        { occurredAt: 1_700_000_000_000, protocolVersion: 1, status: 'ready' },
      ],
    ] as const;

    for (const [schema, payload] of payloads) {
      expect(schema.parse(JSON.parse(JSON.stringify(payload)))).toEqual(payload);
    }
  });

  it('rejects unknown keys, invalid identifiers, and protocol drift', () => {
    expect(
      HealthRequestSchema.safeParse({
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: randomUUID(),
        secret: 'not allowed',
      }).success,
    ).toBe(false);
    expect(
      HealthRequestSchema.safeParse({ protocolVersion: 2, requestId: randomUUID() }).success,
    ).toBe(false);
    expect(
      HealthRequestSchema.safeParse({ protocolVersion: 1, requestId: 'x'.repeat(10_000) }).success,
    ).toBe(false);
  });

  it('bounds response and error strings and validates lifecycle values', () => {
    const requestId = randomUUID();
    expect(
      HealthResponseSchema.safeParse({
        appVersion: 'x'.repeat(65),
        protocolVersion: 1,
        requestId,
        status: 'ok',
      }).success,
    ).toBe(false);
    expect(
      DesktopErrorSchema.safeParse({ code: 'INTERNAL_ERROR', message: 'x'.repeat(161) }).success,
    ).toBe(false);
    expect(
      LifecycleStatusEventSchema.safeParse({
        occurredAt: Number.MAX_SAFE_INTEGER + 1,
        protocolVersion: 1,
        status: 'ready',
      }).success,
    ).toBe(false);
  });
});
