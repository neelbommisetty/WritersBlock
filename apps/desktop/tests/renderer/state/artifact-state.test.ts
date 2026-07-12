import {
  BUILTIN_ARTIFACT_TYPES,
  TimestampSchema,
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import { createArtifactController } from '../../../src/renderer/state/artifact-controller.js';
import {
  INITIAL_ARTIFACT_WORKSPACE_STATE,
  artifactWorkspaceReducer,
  type ArtifactWorkspaceState,
} from '../../../src/renderer/state/artifact-state.js';

const snapshot = {
  artifactId: createArtifactId(),
  artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
  availability: 'present' as const,
  content: '# Opening\n\nDraft.',
  projectId: createProjectId(),
  projectState: 'ready' as const,
  status: 'ready' as const,
  title: 'Opening',
  versionId: createArtifactVersionId(),
};

describe('artifact workspace state', () => {
  it('loads an exact artifact and resets its text selection', async () => {
    let state: ArtifactWorkspaceState = INITIAL_ARTIFACT_WORKSPACE_STATE;
    const api = {
      readArtifact: vi
        .fn()
        .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
      saveArtifact: vi.fn(),
    };
    const controller = createArtifactController({
      api,
      dispatch: (action) => {
        state = artifactWorkspaceReducer(state, action);
      },
      getState: () => state,
    });

    await controller.load(snapshot.projectId, snapshot.artifactId);
    expect(state).toMatchObject({
      artifact: { artifactId: snapshot.artifactId },
      draft: snapshot.content,
      save: { status: 'saved' },
      selection: { end: 0, start: 0, text: '' },
      status: 'ready',
    });
    expect(api.readArtifact).toHaveBeenCalledWith(
      expect.objectContaining({ artifactId: snapshot.artifactId, projectId: snapshot.projectId }),
    );
  });

  it('keeps the committed artifact while a targeted selection is pending and ignores stale completion', async () => {
    let state: ArtifactWorkspaceState = INITIAL_ARTIFACT_WORKSPACE_STATE;
    let resolveSecond!: (value: never) => void;
    const second = { ...snapshot, artifactId: createArtifactId(), title: 'Outline' };
    const pending = new Promise<never>((resolve) => {
      resolveSecond = resolve;
    });
    const api = {
      readArtifact: vi
        .fn()
        .mockResolvedValueOnce({ ok: true, requestId: crypto.randomUUID(), value: snapshot })
        .mockReturnValueOnce(pending),
      saveArtifact: vi.fn(),
    };
    const controller = createArtifactController({
      api,
      dispatch: (action) => {
        state = artifactWorkspaceReducer(state, action);
      },
      getState: () => state,
    });
    await controller.load(snapshot.projectId, snapshot.artifactId);
    const load = controller.load(snapshot.projectId, second.artifactId);
    expect(state).toMatchObject({
      artifact: { artifactId: snapshot.artifactId },
      pendingSelection: { artifactId: second.artifactId },
    });
    state = artifactWorkspaceReducer(state, {
      markdown: 'Must not replace the committed draft while switching',
      type: 'artifact-draft-changed',
    });
    expect(state).toMatchObject({ draft: snapshot.content });
    controller.clear();
    resolveSecond({ ok: true, requestId: crypto.randomUUID(), value: second } as never);
    await load;
    expect(state).toEqual({ status: 'idle' });
  });

  it('blocks switching with a dirty draft and preserves later edits across save success', async () => {
    let state: ArtifactWorkspaceState = INITIAL_ARTIFACT_WORKSPACE_STATE;
    let resolveSave!: (value: never) => void;
    const pendingSave = new Promise<never>((resolve) => {
      resolveSave = resolve;
    });
    const api = {
      readArtifact: vi
        .fn()
        .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
      saveArtifact: vi.fn(() => pendingSave),
    };
    const controller = createArtifactController({
      api,
      dispatch: (action) => {
        state = artifactWorkspaceReducer(state, action);
      },
      getState: () => state,
    });
    await controller.load(snapshot.projectId, snapshot.artifactId);
    state = artifactWorkspaceReducer(state, {
      markdown: 'Submitted',
      type: 'artifact-draft-changed',
    });
    await controller.load(snapshot.projectId, createArtifactId());
    expect(api.readArtifact).toHaveBeenCalledOnce();
    const save = controller.save();
    state = artifactWorkspaceReducer(state, { markdown: 'Newer', type: 'artifact-draft-changed' });
    resolveSave({
      ok: true,
      requestId: crypto.randomUUID(),
      value: {
        artifactId: snapshot.artifactId,
        projectId: snapshot.projectId,
        savedAt: TimestampSchema.parse('2026-07-12T20:00:00.000Z'),
        status: 'saved',
        versionId: createArtifactVersionId(),
      },
    } as never);
    await save;
    expect(state).toMatchObject({
      draft: 'Newer',
      artifact: { content: 'Submitted' },
      save: { status: 'dirty' },
    });
  });

  it('blocks editor saves and artifact navigation while another artifact operation is active', async () => {
    let state: ArtifactWorkspaceState = INITIAL_ARTIFACT_WORKSPACE_STATE;
    let canOperate = true;
    const api = {
      readArtifact: vi
        .fn()
        .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
      saveArtifact: vi.fn(),
    };
    const controller = createArtifactController({
      api,
      canOperate: () => canOperate,
      dispatch: (action) => {
        state = artifactWorkspaceReducer(state, action);
      },
      getState: () => state,
    });
    await controller.load(snapshot.projectId, snapshot.artifactId);
    state = artifactWorkspaceReducer(state, {
      markdown: 'Blocked edit',
      type: 'artifact-draft-changed',
    });
    canOperate = false;

    await controller.load(snapshot.projectId, createArtifactId());
    await controller.save();

    expect(api.readArtifact).toHaveBeenCalledOnce();
    expect(api.saveArtifact).not.toHaveBeenCalled();
    expect(state).toMatchObject({
      artifact: { artifactId: snapshot.artifactId },
      save: { status: 'dirty' },
    });
  });
});
