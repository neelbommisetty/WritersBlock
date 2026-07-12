import {
  BUILTIN_ARTIFACT_TYPES,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import { createArtifactHistoryController } from '../../../src/renderer/state/artifact-history-controller.js';
import {
  artifactHistoryReducer,
  type ArtifactHistoryState,
} from '../../../src/renderer/state/artifact-history-state.js';
import type { ArtifactWorkspaceState } from '../../../src/renderer/state/artifact-state.js';

describe('artifact history controller', () => {
  it('restores once, refreshes the same artifact, and reloads its new history', async () => {
    const projectId = createProjectId();
    const artifactId = createArtifactId();
    const sourceVersionId = createArtifactVersionId();
    const currentVersionId = createArtifactVersionId();
    const restoredVersionId = createArtifactVersionId();
    let artifact: ArtifactWorkspaceState = {
      artifact: {
        artifactId,
        artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
        availability: 'present',
        content: 'Current',
        projectId,
        projectState: 'ready',
        status: 'ready',
        title: 'Opening',
        versionId: currentVersionId,
      },
      draft: 'Current',
      save: { status: 'saved' },
      selection: { end: 0, start: 0, text: '', unit: 'utf16-code-unit' },
      status: 'ready',
    };
    let history: ArtifactHistoryState = { status: 'idle' };
    const versions = (current: ReturnType<typeof createArtifactVersionId>) => [
      {
        createdAt: '2026-07-12T20:00:00.000Z',
        current: current === currentVersionId,
        ordinal: 2,
        source: { type: 'writer-edit' as const },
        versionId: currentVersionId,
      },
      {
        createdAt: '2026-07-12T19:00:00.000Z',
        current: false,
        ordinal: 1,
        source: { type: 'import' as const },
        versionId: sourceVersionId,
      },
    ];
    const api = {
      listArtifactVersions: vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          requestId: '00000000-0000-4000-8000-000000000001',
          value: {
            artifactId,
            currentVersionId,
            projectId,
            truncated: false,
            versions: versions(currentVersionId),
          },
        })
        .mockResolvedValueOnce({
          ok: true,
          requestId: '00000000-0000-4000-8000-000000000003',
          value: {
            artifactId,
            currentVersionId: restoredVersionId,
            projectId,
            truncated: false,
            versions: [
              {
                createdAt: '2026-07-12T21:00:00.000Z',
                current: true,
                ordinal: 3,
                source: { sourceOrdinal: 1, type: 'restore' as const },
                versionId: restoredVersionId,
              },
              ...versions(restoredVersionId),
            ],
          },
        }),
      restoreArtifactVersion: vi.fn().mockResolvedValue({
        ok: true,
        requestId: '00000000-0000-4000-8000-000000000002',
        value: {
          artifactId,
          ordinal: 3,
          projectId,
          restoredAt: '2026-07-12T21:00:00.000Z',
          sourceVersionId,
          status: 'restored',
          versionId: restoredVersionId,
        },
      }),
    };
    const ids = [
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000002',
      '00000000-0000-4000-8000-000000000003',
    ];
    const controller = createArtifactHistoryController({
      api,
      createRequestId: () => ids.shift()!,
      dispatch: (action) => {
        history = artifactHistoryReducer(history, action);
      },
      getArtifactState: () => artifact,
      getState: () => history,
      reloadArtifact: vi.fn(() => {
        if (artifact.status !== 'ready') return Promise.resolve(undefined);
        artifact = {
          ...artifact,
          artifact: { ...artifact.artifact, versionId: restoredVersionId },
        };
        return Promise.resolve(artifact.status === 'ready' ? artifact.artifact : undefined);
      }),
    });

    await controller.load();
    const first = controller.restore(sourceVersionId);
    await controller.restore(sourceVersionId);
    await first;

    expect(api.restoreArtifactVersion).toHaveBeenCalledOnce();
    expect(api.restoreArtifactVersion).toHaveBeenCalledWith(
      expect.objectContaining({ expectedCurrentVersionId: currentVersionId, sourceVersionId }),
    );
    expect(history).toMatchObject({
      currentVersionId: restoredVersionId,
      restore: { message: 'Version 1 restored as new version 3.', status: 'restored' },
      status: 'ready',
    });
  });
});
