import {
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import { createApplicationService } from '../../src/main/application-service.js';
import { ProjectSessionSaveError } from '../../src/main/project-session.js';

const request = () => ({
  artifactId: createArtifactId(),
  baseVersionId: createArtifactVersionId(),
  content: '# Revised',
  projectId: createProjectId(),
  protocolVersion: 1 as const,
  requestId: crypto.randomUUID(),
});

describe('application service manuscript saves', () => {
  it('passes only the domain save command to the project session', async () => {
    const input = request();
    const versionId = createArtifactVersionId();
    const saveActiveManuscript = vi.fn().mockResolvedValue({
      artifactId: input.artifactId,
      projectId: input.projectId,
      savedAt: '2026-07-12T05:01:00.000Z',
      status: 'saved',
      versionId,
    });
    const service = createApplicationService({
      getAppVersion: () => '0.1.0',
      session: { readActiveManuscript: vi.fn(), saveActiveManuscript },
    });

    await expect(service.saveActiveManuscript(input)).resolves.toMatchObject({
      ok: true,
      requestId: input.requestId,
      value: { versionId },
    });
    expect(saveActiveManuscript).toHaveBeenCalledWith({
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
      getAppVersion: () => '0.1.0',
      session: {
        readActiveManuscript: vi.fn(),
        saveActiveManuscript: vi.fn().mockRejectedValue(new ProjectSessionSaveError(code)),
      },
    });

    await expect(service.saveActiveManuscript(input)).resolves.toEqual({
      error: { code, recoveryAction, requestId: input.requestId },
      ok: false,
    });
  });
});
