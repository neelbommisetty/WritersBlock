import { randomUUID } from 'node:crypto';

import {
  BUILTIN_ARTIFACT_TYPES,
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
} from '../../src/contracts/desktop-api.js';
import type { DesktopApi } from '../../src/contracts/desktop-api.js';
import type { ApplicationService } from '../../src/main/application-service.js';
import { registerApplicationIpc, type IpcInvokeEventLike } from '../../src/main/application-ipc.js';
import { createDesktopBridge, type IpcRendererLike } from '../../src/preload/desktop-bridge.js';

type Listener = (event: unknown, payload: unknown) => void;

class FakeRenderer implements IpcRendererLike {
  readonly invoke = vi.fn<(channel: string, input: unknown) => Promise<unknown>>();
  readonly listeners = new Map<string, Set<Listener>>();
  readonly removeListener = vi.fn((channel: string, listener: Listener) => {
    this.listeners.get(channel)?.delete(listener);
  });

  on(channel: string, listener: Listener): void {
    const listeners = this.listeners.get(channel) ?? new Set<Listener>();
    listeners.add(listener);
    this.listeners.set(channel, listeners);
  }

  emit(channel: string, payload: unknown): void {
    for (const listener of this.listeners.get(channel) ?? []) listener({}, payload);
  }
}

const validRequest = (): HealthRequest => ({
  protocolVersion: DESKTOP_PROTOCOL_VERSION,
  requestId: randomUUID(),
});

const validResult = (request: HealthRequest) => ({
  ok: true as const,
  value: {
    appVersion: '0.1.0',
    protocolVersion: DESKTOP_PROTOCOL_VERSION,
    requestId: request.requestId,
    status: 'ok' as const,
  },
});

describe('preload desktop bridge', () => {
  it('exposes only named frozen methods and validates a successful response', async () => {
    const ipc = new FakeRenderer();
    const request = validRequest();
    ipc.invoke.mockResolvedValue(validResult(request));
    const bridge = createDesktopBridge(ipc);

    expect(Object.keys(bridge).sort()).toEqual([
      'cancelAgent',
      'cancelImport',
      'confirmImport',
      'createProject',
      'decideProposal',
      'health',
      'listArtifactVersions',
      'listProjectArtifacts',
      'onLifecycleStatus',
      'openProject',
      'openRecentProject',
      'previewImport',
      'readArtifact',
      'restoreArtifactVersion',
      'runAgent',
      'saveArtifact',
      'selectDirectory',
    ]);
    expect(Object.isFrozen(bridge)).toBe(true);
    await expect(bridge.health(request)).resolves.toEqual(validResult(request));
    expect(ipc.invoke).toHaveBeenCalledWith(DESKTOP_CHANNELS.health, request);
  });

  it('does not invoke for invalid input and converts malformed or rejected responses', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const invalid = { ...validRequest(), unexpected: true } as HealthRequest;
    await expect(bridge.health(invalid)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_REQUEST' },
    });
    expect(ipc.invoke).not.toHaveBeenCalled();

    const request = validRequest();
    ipc.invoke.mockResolvedValueOnce({ raw: new Error('secret') });
    await expect(bridge.health(request)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_RESPONSE' },
    });

    ipc.invoke.mockRejectedValueOnce(new Error('native transport secret'));
    const failed = await bridge.health(request);
    expect(failed).toMatchObject({ ok: false, error: { code: 'INTERNAL_ERROR' } });
    expect(JSON.stringify(failed)).not.toContain('native transport secret');
  });

  it('validates and correlates artifact inventory and exact artifact reads', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const request = { protocolVersion: 1 as const, requestId: randomUUID() };
    const projectId = createProjectId();
    const artifactId = createArtifactId();
    const versionId = createArtifactVersionId();
    const inventory = {
      artifacts: [
        {
          artifactId,
          artifactType: { key: 'scene-notes', label: 'Scene notes' },
          availability: 'present' as const,
          title: 'Arrival',
        },
      ],
      projectId,
      projectState: 'ready' as const,
      status: 'ready' as const,
    };
    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: request.requestId, value: inventory });

    await expect(bridge.listProjectArtifacts(request)).resolves.toEqual({
      ok: true,
      requestId: request.requestId,
      value: inventory,
    });
    expect(ipc.invoke).toHaveBeenCalledWith(DESKTOP_CHANNELS.listProjectArtifacts, request);

    const readRequest = { ...request, artifactId, projectId };
    const snapshot = {
      artifactId,
      artifactType: BUILTIN_ARTIFACT_TYPES.outline,
      availability: 'present' as const,
      content: '# Exact outline',
      projectId,
      projectState: 'ready' as const,
      status: 'ready' as const,
      title: 'Outline',
      versionId,
    };
    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: request.requestId, value: snapshot });
    await expect(bridge.readArtifact(readRequest)).resolves.toEqual({
      ok: true,
      requestId: request.requestId,
      value: snapshot,
    });
    expect(ipc.invoke).toHaveBeenLastCalledWith(DESKTOP_CHANNELS.readArtifact, readRequest);

    ipc.invoke.mockResolvedValue({
      ok: true,
      requestId: randomUUID(),
      value: snapshot,
    });
    await expect(bridge.readArtifact(readRequest)).resolves.toMatchObject({
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
      ok: false,
    });
  });

  it('validates and correlates artifact saves without leaking transport failures', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const request = {
      artifactId: createArtifactId(),
      baseVersionId: createArtifactVersionId(),
      content: '# Revised',
      projectId: createProjectId(),
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };
    const value = {
      artifactId: request.artifactId,
      projectId: request.projectId,
      savedAt: '2026-07-12T18:00:00.000Z' as const,
      status: 'saved' as const,
      versionId: createArtifactVersionId(),
    };
    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: request.requestId, value });

    await expect(bridge.saveArtifact(request)).resolves.toEqual({
      ok: true,
      requestId: request.requestId,
      value,
    });
    expect(ipc.invoke).toHaveBeenCalledWith(DESKTOP_CHANNELS.saveArtifact, request);

    await expect(
      bridge.saveArtifact({ ...request, localPath: '/private/artifact.md' } as never),
    ).resolves.toEqual({
      error: {
        code: 'INVALID_REQUEST',
        recoveryAction: 'retry',
        requestId: request.requestId,
      },
      ok: false,
    });
    expect(ipc.invoke).toHaveBeenCalledTimes(1);

    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: randomUUID(), value });
    await expect(bridge.saveArtifact(request)).resolves.toMatchObject({
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
      ok: false,
    });

    ipc.invoke.mockRejectedValueOnce(new Error('/private/artifact.md secret prose'));
    const failed = await bridge.saveArtifact(request);
    expect(failed).toEqual({
      error: {
        code: 'INTERNAL_ERROR',
        recoveryAction: 'retry',
        requestId: request.requestId,
      },
      ok: false,
    });
    expect(JSON.stringify(failed)).not.toMatch(/private|secret prose/iu);
  });

  it('rejects schema-valid results correlated to another request', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const request = validRequest();
    ipc.invoke.mockResolvedValueOnce(validResult(validRequest())).mockResolvedValueOnce({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'A safe message.',
        requestId: validRequest().requestId,
      },
      ok: false,
    });

    await expect(bridge.health(request)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
    });
    await expect(bridge.health(request)).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
    });
  });

  it('validates correlated agent runs and cancellation without exposing transport errors', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const projectId = createProjectId();
    const request = {
      context: null,
      instruction: 'Review the opening.',
      mode: 'review' as const,
      projectId,
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };
    const value = {
      assistantMessageId: createMessageId(),
      citations: [],
      conversationId: createConversationId(),
      kind: 'response' as const,
      runId: createAgentRunId(),
      status: 'completed' as const,
      text: 'A grounded response.',
    };
    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: request.requestId, value });
    await expect(bridge.runAgent(request)).resolves.toEqual({
      ok: true,
      requestId: request.requestId,
      value,
    });
    expect(ipc.invoke).toHaveBeenLastCalledWith(DESKTOP_CHANNELS.runAgent, request);

    const cancel = {
      projectId,
      protocolVersion: 1 as const,
      requestId: randomUUID(),
      targetRequestId: request.requestId,
    };
    ipc.invoke.mockResolvedValueOnce({
      ok: true,
      requestId: cancel.requestId,
      value: { status: 'cancel-requested', targetRequestId: request.requestId },
    });
    await expect(bridge.cancelAgent(cancel)).resolves.toMatchObject({
      ok: true,
      value: { status: 'cancel-requested' },
    });
    expect(ipc.invoke).toHaveBeenLastCalledWith(DESKTOP_CHANNELS.cancelAgent, cancel);

    await expect(
      bridge.runAgent({ ...request, model: 'forbidden' } as never),
    ).resolves.toMatchObject({
      error: { code: 'INVALID_REQUEST' },
      ok: false,
    });
    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: randomUUID(), value });
    await expect(bridge.runAgent(request)).resolves.toMatchObject({
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
      ok: false,
    });
    ipc.invoke.mockRejectedValueOnce(new Error('/private/manuscript.md provider-secret'));
    const failure = await bridge.runAgent(request);
    expect(failure).toMatchObject({ error: { code: 'INTERNAL_ERROR' }, ok: false });
    expect(JSON.stringify(failure)).not.toMatch(/private|provider-secret/iu);
  });

  it('exposes one strict correlated proposal decision invoke', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const request = {
      action: 'reject' as const,
      projectId: createProjectId(),
      proposalId: createRevisionProposalId(),
      protocolVersion: 1 as const,
      requestId: randomUUID(),
    };
    const result = {
      ok: true as const,
      requestId: request.requestId,
      value: {
        action: 'reject' as const,
        outcome: 'applied' as const,
        proposalId: request.proposalId,
        proposalStatus: 'rejected' as const,
      },
    };
    ipc.invoke.mockResolvedValueOnce(result);
    await expect(bridge.decideProposal(request)).resolves.toEqual(result);
    expect(ipc.invoke).toHaveBeenLastCalledWith(DESKTOP_CHANNELS.decideProposal, request);

    await expect(
      bridge.decideProposal({ ...request, content: 'not allowed' } as never),
    ).resolves.toMatchObject({ error: { code: 'INVALID_REQUEST' }, ok: false });
  });

  it('validates events and unsubscribes exact listener wrappers idempotently', () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const first = vi.fn();
    const second = vi.fn();
    const unsubscribeFirst = bridge.onLifecycleStatus(first);
    bridge.onLifecycleStatus(second);

    ipc.emit(DESKTOP_CHANNELS.lifecycleStatus, { occurredAt: -1, protocolVersion: 1, status: 'x' });
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    const event = {
      occurredAt: 1_700_000_000_000,
      protocolVersion: 1 as const,
      status: 'ready' as const,
    };
    ipc.emit(DESKTOP_CHANNELS.lifecycleStatus, event);
    expect(first).toHaveBeenCalledWith(event);
    expect(second).toHaveBeenCalledWith(event);

    const firstWrapper = [...(ipc.listeners.get(DESKTOP_CHANNELS.lifecycleStatus) ?? [])][0];
    unsubscribeFirst();
    unsubscribeFirst();
    expect(ipc.removeListener).toHaveBeenCalledOnce();
    expect(ipc.removeListener).toHaveBeenCalledWith(DESKTOP_CHANNELS.lifecycleStatus, firstWrapper);
    expect(ipc.listeners.get(DESKTOP_CHANNELS.lifecycleStatus)).toHaveLength(1);
  });

  it('does not register malformed lifecycle listeners', () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const unsafeBridge = bridge as unknown as {
      onLifecycleStatus(listener: unknown): () => void;
    };
    const unsubscribe = unsafeBridge.onLifecycleStatus(null);

    expect(ipc.listeners.size).toBe(0);
    expect(() => unsubscribe()).not.toThrow();
    expect(ipc.removeListener).not.toHaveBeenCalled();
  });

  it('validates and correlates every narrow onboarding invocation', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const requestId = randomUUID();
    const grantId = randomUUID();
    const previewId = randomUUID();
    const project = {
      artifactCount: 0,
      description: null,
      id: createProjectId(),
      missingArtifactCount: 0,
      name: 'Northbound',
      reconciliationStatus: 'clean',
      startupStatus: 'normal',
      updatedAt: '2026-07-12T05:00:00.000Z',
    } as const;
    const cases = [
      {
        channel: DESKTOP_CHANNELS.selectDirectory,
        invoke: (api: DesktopApi, request: never) => api.selectDirectory(request),
        request: { protocolVersion: 1, purpose: 'create', requestId },
        value: { displayName: 'Northbound', grantId },
      },
      {
        channel: DESKTOP_CHANNELS.createProject,
        invoke: (api: DesktopApi, request: never) => api.createProject(request),
        request: {
          description: null,
          directoryGrantId: grantId,
          name: 'Northbound',
          protocolVersion: 1,
          requestId,
        },
        value: project,
      },
      {
        channel: DESKTOP_CHANNELS.openProject,
        invoke: (api: DesktopApi, request: never) => api.openProject(request),
        request: { directoryGrantId: grantId, protocolVersion: 1, requestId },
        value: project,
      },
      {
        channel: DESKTOP_CHANNELS.openRecentProject,
        invoke: (api: DesktopApi, request: never) => api.openRecentProject(request),
        request: { protocolVersion: 1, requestId },
        value: project,
      },
      {
        channel: DESKTOP_CHANNELS.previewImport,
        invoke: (api: DesktopApi, request: never) => api.previewImport(request),
        request: { directoryGrantId: grantId, protocolVersion: 1, requestId },
        value: {
          counts: { included: 0, issues: 1, supported: 0 },
          items: [],
          issues: [{ code: 'unsupported-file', sourceLabels: ['notes.pages'] }],
          previewId,
          source: { displayName: 'Draft', grantId },
        },
      },
      {
        channel: DESKTOP_CHANNELS.confirmImport,
        invoke: (api: DesktopApi, request: never) => api.confirmImport(request),
        request: {
          corrections: [],
          destinationGrantId: grantId,
          destinationName: 'Imported Draft',
          previewId,
          projectDescription: null,
          projectName: 'Imported novel',
          protocolVersion: 1,
          requestId,
        },
        value: project,
      },
      {
        channel: DESKTOP_CHANNELS.cancelImport,
        invoke: (api: DesktopApi, request: never) => api.cancelImport(request),
        request: { protocolVersion: 1, requestId, targetRequestId: randomUUID() },
        value: { cancelled: true },
      },
    ] as const;

    for (const entry of cases) {
      ipc.invoke.mockResolvedValueOnce({ ok: true, requestId, value: entry.value });
      await expect(entry.invoke(bridge, entry.request as never)).resolves.toEqual({
        ok: true,
        requestId,
        value: entry.value,
      });
      expect(ipc.invoke).toHaveBeenLastCalledWith(entry.channel, entry.request);
    }
  });

  it('does not invoke onboarding channels for malformed requests', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const requestId = randomUUID();
    const grantId = randomUUID();
    const calls = [
      () =>
        bridge.selectDirectory({
          protocolVersion: 1,
          purpose: 'create',
          requestId,
          extra: true,
        } as never),
      () => bridge.createProject({ protocolVersion: 1, requestId } as never),
      () =>
        bridge.openProject({
          directoryGrantId: '/private/path',
          protocolVersion: 1,
          requestId,
        } as never),
      () => bridge.openRecentProject({ protocolVersion: 2, requestId } as never),
      () => bridge.previewImport({ directoryGrantId: grantId, protocolVersion: 1 } as never),
      () =>
        bridge.confirmImport({
          destinationName: '../unsafe',
          protocolVersion: 1,
          requestId,
        } as never),
      () =>
        bridge.cancelImport({ protocolVersion: 1, requestId, targetRequestId: 'invalid' } as never),
    ];

    for (const call of calls) {
      await expect(call()).resolves.toMatchObject({
        error: { code: 'INVALID_REQUEST', recoveryAction: 'retry' },
        ok: false,
      });
    }
    expect(ipc.invoke).not.toHaveBeenCalled();
  });

  it('rejects malformed and mismatched onboarding results without leaking transport errors', async () => {
    const ipc = new FakeRenderer();
    const bridge = createDesktopBridge(ipc);
    const request = { protocolVersion: 1 as const, requestId: randomUUID() };

    ipc.invoke.mockResolvedValueOnce({ ok: true, requestId: request.requestId, value: {} });
    await expect(bridge.openRecentProject(request)).resolves.toEqual({
      error: {
        code: 'INVALID_RESPONSE',
        recoveryAction: 'retry',
        requestId: request.requestId,
      },
      ok: false,
    });

    ipc.invoke.mockResolvedValueOnce({
      error: {
        code: 'PROJECT_INVALID',
        recoveryAction: 'choose-another-folder',
        requestId: randomUUID(),
      },
      ok: false,
    });
    await expect(bridge.openRecentProject(request)).resolves.toMatchObject({
      error: { code: 'INVALID_RESPONSE', requestId: request.requestId },
      ok: false,
    });

    ipc.invoke.mockRejectedValueOnce(new Error('/private/manuscript.md'));
    const failure = await bridge.openRecentProject(request);
    expect(failure).toEqual({
      error: { code: 'INTERNAL_ERROR', recoveryAction: 'retry', requestId: request.requestId },
      ok: false,
    });
    expect(JSON.stringify(failure)).not.toContain('manuscript');
  });

  it('completes a pure cross-layer health round trip', async () => {
    let mainHandler: ((event: IpcInvokeEventLike, input: unknown) => unknown) | undefined;
    const service: ApplicationService = {
      cancelAgent: vi.fn(),
      decideProposal: vi.fn(),
      health(request) {
        return Promise.resolve(validResult(request).value);
      },
      listProjectArtifacts: vi.fn(),
      readArtifact: vi.fn(),
      runAgent: vi.fn(),
      saveArtifact: vi.fn(),
    };
    registerApplicationIpc({
      ipcMain: {
        handle: (channel, handler) => {
          if (channel === DESKTOP_CHANNELS.health) mainHandler = handler;
        },
        removeHandler: () => undefined,
      },
      isAuthorizedSender: () => true,
      service,
    });
    const ipc = new FakeRenderer();
    ipc.invoke.mockImplementation((_channel, input) => {
      if (mainHandler === undefined) throw new Error('Expected main handler');
      return Promise.resolve(mainHandler({ sender: {}, senderFrame: {} }, input));
    });

    const request = validRequest();
    await expect(createDesktopBridge(ipc).health(request)).resolves.toEqual(validResult(request));
  });
});
