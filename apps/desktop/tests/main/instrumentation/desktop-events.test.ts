import { describe, expect, it, vi } from 'vitest';
import { createProjectId } from '@writers-block/writing-project-domain';

import {
  createJsonLinesSink,
  DesktopOperationalEventSchema,
  type DesktopOperationalEvent,
} from '../../../src/main/instrumentation/index.js';

const BASE_EVENT = {
  appVersion: '0.1.0',
  durationMs: 12.5,
  method: 'BOOT',
  occurredAt: 1_750_000_000_000,
  process: 'main',
  route: 'desktop:startup',
  schemaVersion: 1,
} as const;

const PROJECT_ID = createProjectId();

const EVENTS = [
  {
    ...BASE_EVENT,
    event: 'desktop.startup.succeeded',
    outcome: 'success',
  },
  {
    ...BASE_EVENT,
    errorCode: 'STARTUP_FAILED',
    event: 'desktop.startup.failed',
    outcome: 'failure',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.health.succeeded',
    method: 'INVOKE',
    outcome: 'success',
    route: 'app:health',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.project.create.succeeded',
    method: 'INVOKE',
    operation: 'create',
    outcome: 'success',
    projectId: PROJECT_ID,
    route: 'project:create',
  },
  {
    ...BASE_EVENT,
    errorCode: 'PROJECT_LOCKED',
    event: 'desktop.project.open.failed',
    method: 'INVOKE',
    operation: 'open',
    outcome: 'failure',
    route: 'project:open',
  },
  {
    ...BASE_EVENT,
    errorCode: 'INTERNAL_ERROR',
    event: 'desktop.health.failed',
    method: 'INVOKE',
    outcome: 'failure',
    route: 'app:health',
  },
  {
    ...BASE_EVENT,
    artifactCount: 3,
    event: 'desktop.artifact.list.succeeded',
    method: 'INVOKE',
    outcome: 'success',
    route: 'workspace:list-artifacts',
    state: 'ready',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.artifact.read.succeeded',
    method: 'INVOKE',
    outcome: 'success',
    route: 'workspace:read-artifact',
    state: 'too-large',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.artifact.save.succeeded',
    method: 'INVOKE',
    outcome: 'success',
    route: 'workspace:save-artifact',
    status: 'saved',
  },
  {
    ...BASE_EVENT,
    errorCode: 'SAVE_CONFLICT',
    event: 'desktop.artifact.save.failed',
    method: 'INVOKE',
    outcome: 'failure',
    route: 'workspace:save-artifact',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.directory.selection.succeeded',
    method: 'INVOKE',
    outcome: 'success',
    purpose: 'import-destination',
    route: 'project:select-directory',
    selected: false,
  },
  {
    ...BASE_EVENT,
    event: 'desktop.import.preview.succeeded',
    importType: 'directory',
    includedCount: 2,
    issueCount: 1,
    method: 'INVOKE',
    outcome: 'success',
    route: 'project:preview-import',
    supportedCount: 3,
  },
  {
    ...BASE_EVENT,
    event: 'desktop.import.confirm.succeeded',
    importType: 'directory',
    includedCount: 2,
    issueCount: 1,
    method: 'INVOKE',
    outcome: 'success',
    projectId: PROJECT_ID,
    route: 'project:confirm-import',
    supportedCount: 3,
  },
  {
    ...BASE_EVENT,
    errorCode: 'IMPORT_CONFLICT',
    event: 'desktop.import.cancel.failed',
    importType: 'directory',
    method: 'INVOKE',
    operation: 'cancel',
    outcome: 'failure',
    route: 'project:cancel-import',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.agent.run.succeeded',
    method: 'RUN',
    outcome: 'success',
    route: 'agent:run',
  },
  {
    ...BASE_EVENT,
    errorCode: 'PROVIDER_UNAVAILABLE',
    event: 'desktop.agent.run.failed',
    method: 'RUN',
    outcome: 'failure',
    route: 'agent:run',
  },
  {
    ...BASE_EVENT,
    event: 'desktop.agent.run.cancelled',
    method: 'RUN',
    outcome: 'cancelled',
    route: 'agent:run',
  },
] as const satisfies readonly DesktopOperationalEvent[];

describe('desktop operational events', () => {
  it.each(EVENTS)('accepts the exact $event schema', (event) => {
    expect(DesktopOperationalEventSchema.parse(event)).toEqual(event);
  });

  it.each(['metadata', 'content', 'prompt', 'path', 'message', 'manuscript'])(
    'rejects the content-like or arbitrary key %s',
    (key) => {
      expect(
        DesktopOperationalEventSchema.safeParse({ ...EVENTS[0], [key]: 'private prose' }).success,
      ).toBe(false);
    },
  );

  it('rejects raw errors and mismatched route, method, outcome, or error codes', () => {
    const results = [
      { ...EVENTS[0], error: new Error('private') },
      { ...EVENTS[0], route: 'https://private.example' },
      { ...EVENTS[0], method: 'GET' },
      { ...EVENTS[0], outcome: 'failure' },
      { ...EVENTS[4], errorCode: 'RAW_PROVIDER_ERROR' },
      { ...EVENTS[3], route: 'project:open' },
      { ...EVENTS[4], event: 'desktop.project.create.failed' },
      { ...EVENTS[11], route: 'project:confirm-import' },
      { ...EVENTS[10], content: 'private artifact prose' },
      { ...EVENTS[8], artifactId: 'private-id' },
      { ...EVENTS[9], errorCode: 'RAW_STORE_ERROR' },
      { ...EVENTS[15], errorCode: 'RAW_PROVIDER_ERROR' },
      { ...EVENTS[14], provider: 'openai' },
      { ...EVENTS[16], tokenCount: 100 },
    ].map((event) => DesktopOperationalEventSchema.safeParse(event).success);
    expect(results).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('JSON-lines sink', () => {
  it('writes exactly one validated JSON object per line', () => {
    const writeLine = vi.fn<(line: string) => void>();
    const sink = createJsonLinesSink({ writeLine });

    expect(sink.write(EVENTS[2])).toBe(true);
    expect(writeLine).toHaveBeenCalledOnce();
    const line = writeLine.mock.calls[0]?.[0];
    expect(line?.endsWith('\n')).toBe(true);
    expect(JSON.parse(line ?? '')).toEqual(EVENTS[2]);
  });

  it('does not stringify or write rejected input', () => {
    const writeLine = vi.fn<(line: string) => void>();
    const sink = createJsonLinesSink({ writeLine });
    const rejected = { ...EVENTS[0], prompt: 'private manuscript prose' };

    expect(sink.write(rejected)).toBe(false);
    expect(writeLine).not.toHaveBeenCalled();
  });

  it('contains writer failure without changing application control flow', () => {
    const sink = createJsonLinesSink({
      writeLine() {
        throw new Error('output unavailable');
      },
    });

    expect(sink.write(EVENTS[0])).toBe(false);
  });
});
