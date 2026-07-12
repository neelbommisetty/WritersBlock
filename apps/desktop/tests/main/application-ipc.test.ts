import { randomUUID } from 'node:crypto';

import {
  TimestampSchema,
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
  createProjectId,
  createRevisionProposalId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import {
  DESKTOP_CHANNELS,
  DESKTOP_PROTOCOL_VERSION,
  type HealthRequest,
  type HealthResult,
} from '../../src/contracts/desktop-api.js';
import type { ApplicationService } from '../../src/main/application-service.js';
import {
  publishLifecycleStatus,
  registerApplicationIpc,
  type IpcInvokeEventLike,
  type IpcMainLike,
} from '../../src/main/application-ipc.js';
import {
  createDesktopOperationalRecorder,
  DesktopOperationalEventSchema,
} from '../../src/main/instrumentation/index.js';
import type { ProjectOnboardingService } from '../../src/main/project-onboarding-service.js';

class FakeIpcMain implements IpcMainLike {
  handler?: (event: IpcInvokeEventLike, input: unknown) => unknown;
  readonly removeHandler = vi.fn();

  handle(channel: string, listener: (event: IpcInvokeEventLike, input: unknown) => unknown): void {
    if (channel === DESKTOP_CHANNELS.health) this.handler = listener;
  }
}

class MultiChannelIpcMain implements IpcMainLike {
  readonly handlers = new Map<string, (event: IpcInvokeEventLike, input: unknown) => unknown>();
  readonly removeHandler = vi.fn();

  handle(channel: string, listener: (event: IpcInvokeEventLike, input: unknown) => unknown): void {
    this.handlers.set(channel, listener);
  }
}

const validRequest = (): HealthRequest => ({
  protocolVersion: DESKTOP_PROTOCOL_VERSION,
  requestId: randomUUID(),
});

function createService(): ApplicationService {
  return {
    cancelAgent: vi.fn(),
    decideProposal: vi.fn(),
    health: vi.fn((request: HealthRequest) =>
      Promise.resolve({
        appVersion: '0.1.0',
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: request.requestId,
        status: 'ok' as const,
      }),
    ),
    listProjectArtifacts: vi.fn(),
    readArtifact: vi.fn(),
    runAgent: vi.fn(),
    saveArtifact: vi.fn(),
  };
}

async function invoke(
  ipcMain: FakeIpcMain,
  event: IpcInvokeEventLike,
  input: unknown,
): Promise<HealthResult> {
  if (ipcMain.handler === undefined) throw new Error('Expected registered handler');
  return (await ipcMain.handler(event, input)) as HealthResult;
}

function invokeChannel(
  ipcMain: MultiChannelIpcMain,
  channel: string,
  input: unknown,
): Promise<unknown> {
  const handler = ipcMain.handlers.get(channel);
  if (handler === undefined) throw new Error(`Expected registered handler: ${channel}`);
  return Promise.resolve(handler({ sender: {}, senderFrame: {} }, input));
}

function createOnboardingService(): {
  readonly selectDirectory: ReturnType<typeof vi.fn<ProjectOnboardingService['selectDirectory']>>;
  readonly service: ProjectOnboardingService;
} {
  const selectDirectory = vi.fn<ProjectOnboardingService['selectDirectory']>((request) =>
    Promise.resolve({
      ok: true as const,
      requestId: request.requestId,
      value: null,
    }),
  );
  return {
    selectDirectory,
    service: {
      cancelImport: vi.fn(),
      confirmImport: vi.fn(),
      createProject: vi.fn(),
      dispose: vi.fn(),
      openProject: vi.fn(),
      openRecentProject: vi.fn(),
      previewImport: vi.fn(),
      selectDirectory,
    },
  };
}

describe('main application IPC', () => {
  it('validates agent senders before parsing and correlates run and cancel responses', async () => {
    const ipcMain = new MultiChannelIpcMain();
    const service = createService();
    const projectId = createProjectId();
    const request = {
      context: null,
      instruction: 'Review this.',
      mode: 'review' as const,
      projectId,
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };
    vi.mocked(service.runAgent).mockResolvedValue({
      ok: true,
      requestId: request.requestId,
      value: {
        assistantMessageId: createMessageId(),
        citations: [],
        conversationId: createConversationId(),
        kind: 'response',
        runId: createAgentRunId(),
        status: 'completed',
        text: 'Grounded.',
      },
    });
    registerApplicationIpc({ ipcMain, isAuthorizedSender: () => true, service });

    await expect(invokeChannel(ipcMain, DESKTOP_CHANNELS.runAgent, request)).resolves.toMatchObject(
      {
        ok: true,
        requestId: request.requestId,
      },
    );
    expect(service.runAgent).toHaveBeenCalledWith(request);

    const cancel = {
      projectId,
      protocolVersion: 1 as const,
      requestId: randomUUID(),
      targetRequestId: request.requestId,
    };
    vi.mocked(service.cancelAgent).mockResolvedValue({
      ok: true,
      requestId: cancel.requestId,
      value: { status: 'cancel-requested', targetRequestId: request.requestId },
    });
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.cancelAgent, cancel),
    ).resolves.toMatchObject({ ok: true, value: { status: 'cancel-requested' } });

    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.runAgent, { ...request, provider: 'secret' }),
    ).resolves.toMatchObject({ error: { code: 'INVALID_REQUEST' }, ok: false });
    expect(service.runAgent).toHaveBeenCalledOnce();

    vi.mocked(service.runAgent).mockResolvedValue({
      error: {
        code: 'INTERNAL_ERROR',
        recoveryAction: 'retry',
        requestId: randomUUID(),
      },
      ok: false,
    });
    await expect(invokeChannel(ipcMain, DESKTOP_CHANNELS.runAgent, request)).resolves.toMatchObject(
      {
        error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
        ok: false,
      },
    );

    const unauthorized = new MultiChannelIpcMain();
    const authorize = vi.fn(() => false);
    registerApplicationIpc({ ipcMain: unauthorized, isAuthorizedSender: authorize, service });
    await expect(
      invokeChannel(unauthorized, DESKTOP_CHANNELS.runAgent, { raw: '/private/secret' }),
    ).resolves.toEqual({
      error: { code: 'UNAUTHORIZED_SENDER', recoveryAction: 'retry' },
      ok: false,
    });
    expect(authorize).toHaveBeenCalledOnce();
  });

  it('routes an authorized valid request through the application service', async () => {
    const ipcMain = new FakeIpcMain();
    const service = createService();
    const request = validRequest();
    registerApplicationIpc({ ipcMain, isAuthorizedSender: () => true, service });

    await expect(invoke(ipcMain, { sender: {}, senderFrame: {} }, request)).resolves.toEqual({
      ok: true,
      value: {
        appVersion: '0.1.0',
        protocolVersion: 1,
        requestId: request.requestId,
        status: 'ok',
      },
    });
    expect(service.health).toHaveBeenCalledOnce();
  });

  it('rejects unauthorized and malformed requests before the service', async () => {
    const ipcMain = new FakeIpcMain();
    const service = createService();
    let authorized = false;
    registerApplicationIpc({ ipcMain, isAuthorizedSender: () => authorized, service });

    const unauthorized = await invoke(ipcMain, { sender: {}, senderFrame: {} }, validRequest());
    expect(unauthorized).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_SENDER' } });

    authorized = true;
    const malformed = await invoke(
      ipcMain,
      { sender: {}, senderFrame: {} },
      {
        ...validRequest(),
        unexpected: true,
      },
    );
    expect(malformed).toMatchObject({ ok: false, error: { code: 'INVALID_REQUEST' } });
    expect(service.health).not.toHaveBeenCalled();
  });

  it('converts sender authorization exceptions into a safe rejection', async () => {
    const ipcMain = new FakeIpcMain();
    const service = createService();
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => {
        throw new Error('destroyed frame secret');
      },
      service,
    });

    const result = await invoke(ipcMain, { sender: {}, senderFrame: {} }, validRequest());
    expect(result).toMatchObject({ ok: false, error: { code: 'UNAUTHORIZED_SENDER' } });
    expect(JSON.stringify(result)).not.toContain('destroyed frame secret');
    expect(service.health).not.toHaveBeenCalled();
  });

  it('converts malformed service output and thrown secrets into safe errors', async () => {
    const ipcMain = new FakeIpcMain();
    const request = validRequest();
    const health = vi
      .fn<ApplicationService['health']>()
      .mockResolvedValueOnce({
        appVersion: '0.1.0',
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: randomUUID(),
        status: 'ok',
      })
      .mockResolvedValueOnce({ requestId: request.requestId } as never)
      .mockRejectedValueOnce(new Error('database-password and stack'));
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => true,
      service: {
        cancelAgent: vi.fn(),
        decideProposal: vi.fn(),
        health,
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        runAgent: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });

    const invalid = await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    expect(invalid).toMatchObject({ ok: false, error: { code: 'INVALID_RESPONSE' } });

    const malformed = await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    expect(malformed).toMatchObject({ ok: false, error: { code: 'INVALID_RESPONSE' } });

    const failed = await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    expect(failed).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
    expect(JSON.stringify(failed)).not.toContain('database-password');
    expect(JSON.stringify(failed)).not.toContain('stack');
  });

  it('emits one exact operational event for every authoritative health outcome', async () => {
    const ipcMain = new FakeIpcMain();
    const request = validRequest();
    const events: unknown[] = [];
    let monotonicTime = 0;
    let authorized = false;
    const health = vi
      .fn<ApplicationService['health']>()
      .mockResolvedValueOnce({
        appVersion: '0.1.0',
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: request.requestId,
        status: 'ok',
      })
      .mockResolvedValueOnce({
        appVersion: '0.1.0',
        protocolVersion: DESKTOP_PROTOCOL_VERSION,
        requestId: randomUUID(),
        status: 'ok',
      })
      .mockRejectedValueOnce(new Error('/private/manuscript.md provider-token'));
    const operationalEvents = createDesktopOperationalRecorder({
      getAppVersion: () => '0.1.0',
      now: () => {
        const current = monotonicTime;
        monotonicTime += 5;
        return current;
      },
      occurredAt: () => 1_750_000_000_000,
      sink: {
        write(event) {
          events.push(event);
          return true;
        },
      },
    });
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => authorized,
      operationalEvents,
      service: {
        cancelAgent: vi.fn(),
        decideProposal: vi.fn(),
        health,
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        runAgent: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });

    await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    authorized = true;
    await invoke(ipcMain, { sender: {}, senderFrame: {} }, { ...request, unexpected: true });
    await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);
    await invoke(ipcMain, { sender: {}, senderFrame: {} }, request);

    const parsedEvents = DesktopOperationalEventSchema.array().parse(events);
    expect(
      parsedEvents.map(({ durationMs, event, outcome }) => ({ durationMs, event, outcome })),
    ).toEqual([
      { durationMs: 5, event: 'desktop.health.failed', outcome: 'failure' },
      { durationMs: 5, event: 'desktop.health.failed', outcome: 'failure' },
      { durationMs: 5, event: 'desktop.health.succeeded', outcome: 'success' },
      { durationMs: 5, event: 'desktop.health.failed', outcome: 'failure' },
      { durationMs: 5, event: 'desktop.health.failed', outcome: 'failure' },
    ]);
    expect(
      parsedEvents.map((event) => ('errorCode' in event ? event.errorCode : undefined)),
    ).toEqual([
      'UNAUTHORIZED_SENDER',
      'INVALID_REQUEST',
      undefined,
      'INVALID_RESPONSE',
      'INTERNAL_ERROR',
    ]);
    expect(JSON.stringify(parsedEvents)).not.toContain('/private/manuscript.md');
    expect(JSON.stringify(parsedEvents)).not.toContain('provider-token');
  });

  it('removes the exact health handler and validates status events before send', () => {
    const ipcMain = new FakeIpcMain();
    const dispose = registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => true,
      service: createService(),
    });
    dispose();
    expect(ipcMain.removeHandler).toHaveBeenCalledWith(DESKTOP_CHANNELS.health);

    const target = { send: vi.fn() };
    publishLifecycleStatus(target, {
      occurredAt: 1_700_000_000_000,
      protocolVersion: 1,
      status: 'ready',
    });
    expect(target.send).toHaveBeenCalledWith(DESKTOP_CHANNELS.lifecycleStatus, {
      occurredAt: 1_700_000_000_000,
      protocolVersion: 1,
      status: 'ready',
    });
    expect(() =>
      publishLifecycleStatus(target, { occurredAt: -1, protocolVersion: 1, status: 'ready' }),
    ).toThrow();
  });

  it('authorizes, validates, correlates, and instruments artifact inventory and reads', async () => {
    const ipcMain = new MultiChannelIpcMain();
    const request = { protocolVersion: 1 as const, requestId: randomUUID() };
    const projectId = createProjectId();
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const listProjectArtifacts = vi.fn<ApplicationService['listProjectArtifacts']>((input) =>
      Promise.resolve({
        ok: true,
        requestId: input.requestId,
        value: {
          artifacts: [
            {
              artifactId,
              artifactType: { key: 'scene-notes', label: 'Scene notes' },
              availability: 'present',
              title: 'Arrival',
            },
          ],
          projectId,
          projectState: 'ready',
          status: 'ready',
        },
      }),
    );
    const readArtifact = vi.fn<ApplicationService['readArtifact']>((input) =>
      Promise.resolve({
        ok: true,
        requestId: input.requestId,
        value: {
          artifactId,
          artifactType: { key: 'scene-notes', label: 'Scene notes' },
          availability: 'present',
          content: 'Private artifact content',
          projectId,
          projectState: 'ready',
          status: 'ready',
          title: 'Arrival',
          versionId,
        },
      }),
    );
    const events: unknown[] = [];
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => true,
      operationalEvents: createDesktopOperationalRecorder({
        getAppVersion: () => '0.1.0',
        sink: {
          write: (event) => {
            events.push(event);
            return true;
          },
        },
      }),
      service: {
        cancelAgent: vi.fn(),
        decideProposal: vi.fn(),
        health: vi.fn(),
        listProjectArtifacts,
        readArtifact,
        runAgent: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });

    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.listProjectArtifacts, request),
    ).resolves.toMatchObject({
      ok: true,
      requestId: request.requestId,
      value: { projectId, status: 'ready' },
    });
    expect(listProjectArtifacts).toHaveBeenCalledWith(request);

    const readRequest = { ...request, artifactId, projectId };
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.readArtifact, readRequest),
    ).resolves.toMatchObject({
      ok: true,
      requestId: request.requestId,
      value: { artifactId, content: 'Private artifact content' },
    });
    expect(readArtifact).toHaveBeenCalledWith(readRequest);
    expect(events).toEqual([
      expect.objectContaining({
        artifactCount: 1,
        event: 'desktop.artifact.list.succeeded',
        state: 'ready',
      }),
      expect.objectContaining({
        event: 'desktop.artifact.read.succeeded',
        state: 'ready',
      }),
    ]);

    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.readArtifact, {
        ...readRequest,
        localPath: '/private/artifact.md',
      }),
    ).resolves.toMatchObject({ error: { code: 'INVALID_REQUEST' }, ok: false });
    expect(JSON.stringify(events)).not.toMatch(
      /Private artifact content|artifactId|projectId|versionId|localPath/iu,
    );
  });

  it('authorizes, validates, correlates, and privately instruments artifact saves', async () => {
    const ipcMain = new MultiChannelIpcMain();
    const request = {
      artifactId: createArtifactId(),
      baseVersionId: createArtifactVersionId(),
      content: '# Revised\n\nPrivate artifact prose.',
      projectId: createProjectId(),
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };
    const savedVersionId = createArtifactVersionId();
    const saveArtifact = vi.fn<ApplicationService['saveArtifact']>((input) =>
      Promise.resolve({
        ok: true,
        requestId: input.requestId,
        value: {
          artifactId: input.artifactId,
          projectId: input.projectId,
          savedAt: TimestampSchema.parse('2026-07-12T18:00:00.000Z'),
          status: 'saved',
          versionId: savedVersionId,
        },
      }),
    );
    const events: unknown[] = [];
    let authorized = false;
    registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => authorized,
      operationalEvents: createDesktopOperationalRecorder({
        getAppVersion: () => '0.1.0',
        sink: {
          write: (event) => {
            events.push(event);
            return true;
          },
        },
      }),
      service: {
        cancelAgent: vi.fn(),
        decideProposal: vi.fn(),
        health: vi.fn(),
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        runAgent: vi.fn(),
        saveArtifact,
      },
    });

    await expect(invokeChannel(ipcMain, DESKTOP_CHANNELS.saveArtifact, request)).resolves.toEqual({
      error: { code: 'UNAUTHORIZED_SENDER', recoveryAction: 'retry' },
      ok: false,
    });
    expect(saveArtifact).not.toHaveBeenCalled();

    authorized = true;
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.saveArtifact, {
        ...request,
        localPath: '/private/artifact.md',
      }),
    ).resolves.toMatchObject({ error: { code: 'INVALID_REQUEST' }, ok: false });
    expect(saveArtifact).not.toHaveBeenCalled();

    await expect(invokeChannel(ipcMain, DESKTOP_CHANNELS.saveArtifact, request)).resolves.toEqual({
      ok: true,
      requestId: request.requestId,
      value: {
        artifactId: request.artifactId,
        projectId: request.projectId,
        savedAt: '2026-07-12T18:00:00.000Z',
        status: 'saved',
        versionId: savedVersionId,
      },
    });
    expect(saveArtifact).toHaveBeenCalledWith(request);

    saveArtifact.mockResolvedValueOnce({
      error: {
        code: 'SAVE_CONFLICT',
        recoveryAction: 'reopen-project',
        requestId: randomUUID(),
      },
      ok: false,
    });
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.saveArtifact, request),
    ).resolves.toMatchObject({ error: { code: 'INVALID_RESPONSE' }, ok: false });

    expect(
      DesktopOperationalEventSchema.array()
        .parse(events)
        .map((event) =>
          'status' in event
            ? { event: event.event, status: event.status }
            : { errorCode: 'errorCode' in event ? event.errorCode : undefined, event: event.event },
        ),
    ).toEqual([
      { errorCode: 'UNAUTHORIZED_SENDER', event: 'desktop.artifact.save.failed' },
      { errorCode: 'INVALID_REQUEST', event: 'desktop.artifact.save.failed' },
      { event: 'desktop.artifact.save.succeeded', status: 'saved' },
      { errorCode: 'INVALID_RESPONSE', event: 'desktop.artifact.save.failed' },
    ]);
    expect(JSON.stringify(events)).not.toMatch(
      /Private artifact prose|artifactId|projectId|versionId|requestId|localPath/iu,
    );
  });

  it('authorizes and correlates every fixed onboarding handler without exposing generic IPC', async () => {
    const ipcMain = new MultiChannelIpcMain();
    const onboarding = createOnboardingService();
    let authorized = false;
    const dispose = registerApplicationIpc({
      ipcMain,
      isAuthorizedSender: () => authorized,
      onboarding: onboarding.service,
      service: createService(),
    });
    const request = {
      protocolVersion: DESKTOP_PROTOCOL_VERSION,
      purpose: 'import' as const,
      requestId: randomUUID(),
    };

    expect([...ipcMain.handlers.keys()].sort()).toEqual(
      [
        DESKTOP_CHANNELS.cancelAgent,
        DESKTOP_CHANNELS.cancelImport,
        DESKTOP_CHANNELS.confirmImport,
        DESKTOP_CHANNELS.createProject,
        DESKTOP_CHANNELS.health,
        DESKTOP_CHANNELS.listProjectArtifacts,
        DESKTOP_CHANNELS.listArtifactVersions,
        DESKTOP_CHANNELS.openProject,
        DESKTOP_CHANNELS.openRecentProject,
        DESKTOP_CHANNELS.previewImport,
        DESKTOP_CHANNELS.decideProposal,
        DESKTOP_CHANNELS.readArtifact,
        DESKTOP_CHANNELS.runAgent,
        DESKTOP_CHANNELS.saveArtifact,
        DESKTOP_CHANNELS.restoreArtifactVersion,
        DESKTOP_CHANNELS.selectDirectory,
      ].sort(),
    );
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.selectDirectory, request),
    ).resolves.toEqual({
      error: { code: 'UNAUTHORIZED_SENDER', recoveryAction: 'retry' },
      ok: false,
    });
    expect(onboarding.selectDirectory).not.toHaveBeenCalled();

    authorized = true;
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.selectDirectory, { ...request, path: '/private' }),
    ).resolves.toMatchObject({
      error: { code: 'INVALID_REQUEST', requestId: request.requestId },
      ok: false,
    });
    expect(onboarding.selectDirectory).not.toHaveBeenCalled();

    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.selectDirectory, request),
    ).resolves.toEqual({ ok: true, requestId: request.requestId, value: null });
    expect(onboarding.selectDirectory).toHaveBeenCalledWith(request);

    onboarding.selectDirectory.mockResolvedValueOnce({
      ok: true,
      requestId: randomUUID(),
      value: null,
    });
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.selectDirectory, request),
    ).resolves.toMatchObject({
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
      ok: false,
    });

    dispose();
    expect(ipcMain.removeHandler).toHaveBeenCalledTimes(16);
    for (const channel of ipcMain.handlers.keys()) {
      expect(ipcMain.removeHandler).toHaveBeenCalledWith(channel);
    }
  });

  it('validates proposal sender and strict request before invoking the service', async () => {
    const ipcMain = new MultiChannelIpcMain();
    const service = createService();
    let authorized = false;
    registerApplicationIpc({ ipcMain, isAuthorizedSender: () => authorized, service });
    const request = {
      action: 'accept' as const,
      projectId: createProjectId(),
      proposalId: createRevisionProposalId(),
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };

    await expect(invokeChannel(ipcMain, DESKTOP_CHANNELS.decideProposal, request)).resolves.toEqual(
      {
        error: { code: 'UNAUTHORIZED_SENDER', recoveryAction: 'retry' },
        ok: false,
      },
    );
    expect(service.decideProposal).not.toHaveBeenCalled();

    authorized = true;
    await expect(
      invokeChannel(ipcMain, DESKTOP_CHANNELS.decideProposal, {
        ...request,
        replacementMarkdown: 'renderer authority',
      }),
    ).resolves.toMatchObject({ error: { code: 'INVALID_REQUEST' }, ok: false });
    expect(service.decideProposal).not.toHaveBeenCalled();
  });
});
