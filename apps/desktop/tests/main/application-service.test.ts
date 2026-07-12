import {
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createMessageId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import { createApplicationService } from '../../src/main/application-service.js';
import { ProjectSessionArtifactError } from '../../src/main/project-session.js';

const request = () => ({
  artifactId: createArtifactId(),
  baseVersionId: createArtifactVersionId(),
  content: '# Revised',
  projectId: createProjectId(),
  protocolVersion: 1 as const,
  requestId: crypto.randomUUID(),
});

describe('application service artifact workspace', () => {
  it('keeps the project agent runtime main-only while delegating the product call', async () => {
    const output = {
      assistantMessageId: createMessageId(),
      conversationId: createConversationId(),
      runId: createAgentRunId(),
      text: 'Grounded answer.',
      usage: { inputTokens: 10, outputTokens: 4, totalTokens: 14 },
    };
    const run = vi.fn().mockResolvedValue(output);
    const service = createApplicationService({
      agentRuntime: { run },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn(),
      },
    });
    const input = { instruction: 'Review this.', projectId: createProjectId() };

    await expect(service.runProjectAgent(input)).resolves.toEqual(output);
    expect(run).toHaveBeenCalledWith(input, undefined);
  });

  it('passes exact artifact read and save commands to the project session', async () => {
    const input = request();
    const versionId = createArtifactVersionId();
    const readArtifact = vi.fn().mockReturnValue({
      artifactId: input.artifactId,
      artifactType: { key: 'scene-notes', label: 'Scene notes' },
      availability: 'present',
      content: '# Revised',
      projectId: input.projectId,
      projectState: 'ready',
      status: 'ready',
      title: 'Arrival',
      versionId: input.baseVersionId,
    });
    const saveArtifact = vi.fn().mockResolvedValue({
      artifactId: input.artifactId,
      projectId: input.projectId,
      savedAt: '2026-07-12T05:01:00.000Z',
      status: 'saved',
      versionId,
    });
    const service = createApplicationService({
      agentRuntime: { run: vi.fn() },
      getAppVersion: () => '0.1.0',
      session: { listProjectArtifacts: vi.fn(), readArtifact, saveArtifact },
    });

    await expect(
      service.readArtifact({
        artifactId: input.artifactId,
        projectId: input.projectId,
        protocolVersion: 1,
        requestId: input.requestId,
      }),
    ).resolves.toMatchObject({ ok: true, value: { artifactId: input.artifactId } });
    expect(readArtifact).toHaveBeenCalledWith({
      artifactId: input.artifactId,
      projectId: input.projectId,
    });

    await expect(service.saveArtifact(input)).resolves.toMatchObject({
      ok: true,
      requestId: input.requestId,
      value: { versionId },
    });
    expect(saveArtifact).toHaveBeenCalledWith({
      artifactId: input.artifactId,
      baseVersionId: input.baseVersionId,
      content: input.content,
      projectId: input.projectId,
    });
  });

  it.each([
    ['STALE_VERSION', 'reopen-project'],
    ['PROJECT_NEEDS_REVIEW', 'review-files-and-reopen'],
    ['INTERNAL_ERROR', 'retry'],
  ] as const)('maps %s to bounded recovery copy inputs', async (code, recoveryAction) => {
    const input = request();
    const service = createApplicationService({
      agentRuntime: { run: vi.fn() },
      getAppVersion: () => '0.1.0',
      session: {
        listProjectArtifacts: vi.fn(),
        readArtifact: vi.fn(),
        saveArtifact: vi.fn().mockRejectedValue(new ProjectSessionArtifactError(code)),
      },
    });

    await expect(service.saveArtifact(input)).resolves.toEqual({
      error: { code, recoveryAction, requestId: input.requestId },
      ok: false,
    });
  });
});
