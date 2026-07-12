import {
  createArtifactId,
  createArtifactVersionId,
  createProjectId,
} from '@writers-block/writing-project-domain';
import { describe, expect, it, vi } from 'vitest';

import { createManuscriptController } from '../../../src/renderer/state/manuscript-controller.js';
import {
  INITIAL_MANUSCRIPT_WORKSPACE_STATE,
  manuscriptWorkspaceReducer,
  type ManuscriptWorkspaceState,
} from '../../../src/renderer/state/manuscript-state.js';

const snapshot = {
  artifactId: createArtifactId(),
  availability: 'present' as const,
  content: '# Opening\n\nDraft.',
  projectId: createProjectId(),
  projectState: 'ready' as const,
  status: 'ready' as const,
  title: 'Opening',
  versionId: createArtifactVersionId(),
};

describe('manuscript workspace state', () => {
  it('loads the active snapshot and marks changed draft content dirty', async () => {
    let state = INITIAL_MANUSCRIPT_WORKSPACE_STATE;
    const api = {
      readActiveManuscript: vi
        .fn()
        .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
      saveActiveManuscript: vi.fn(),
    };
    const controller = createManuscriptController({
      api,
      createRequestId: () => '11111111-1111-4111-8111-111111111111',
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
      getState: () => state,
    });

    await controller.load();
    expect(state).toMatchObject({
      draft: snapshot.content,
      save: { status: 'saved' },
      status: 'ready',
    });
    state = manuscriptWorkspaceReducer(state, {
      markdown: 'Changed',
      type: 'manuscript-draft-changed',
    });
    state = manuscriptWorkspaceReducer(state, {
      selection: { end: 7, start: 0, text: 'Changed', unit: 'utf16-code-unit' },
      type: 'manuscript-selection-changed',
    });
    expect(state).toMatchObject({
      draft: 'Changed',
      save: { status: 'dirty' },
      selection: { end: 7, start: 0 },
    });
    expect(api.readActiveManuscript).toHaveBeenCalledWith({
      protocolVersion: 1,
      requestId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('bounds transport failures and ignores completion after clear', async () => {
    let resolve!: (value: never) => void;
    const pending = new Promise<never>((done) => {
      resolve = done;
    });
    let state = INITIAL_MANUSCRIPT_WORKSPACE_STATE;
    const controller = createManuscriptController({
      api: { readActiveManuscript: vi.fn(() => pending), saveActiveManuscript: vi.fn() },
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
      getState: () => state,
    });
    const load = controller.load();
    controller.clear();
    resolve({ ok: true, requestId: crypto.randomUUID(), value: snapshot } as never);
    await load;
    expect(state).toEqual({ status: 'idle' });

    const failing = createManuscriptController({
      api: {
        readActiveManuscript: vi.fn().mockRejectedValue(new Error('/private/secret.md')),
        saveActiveManuscript: vi.fn(),
      },
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
      getState: () => state,
    });
    await failing.load();
    expect(state).toMatchObject({ reason: 'UNEXPECTED_FAILURE', status: 'failed' });
    expect(JSON.stringify(state)).not.toContain('secret');
  });

  it('advances only the submitted baseline when the writer edits during a save', async () => {
    let state: ManuscriptWorkspaceState = INITIAL_MANUSCRIPT_WORKSPACE_STATE;
    let resolveSave!: (value: never) => void;
    const pendingSave = new Promise<never>((resolve) => {
      resolveSave = resolve;
    });
    const nextVersionId = createArtifactVersionId();
    const saveActiveManuscript = vi.fn(() => pendingSave);
    const requestIds = [
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
    ];
    const controller = createManuscriptController({
      api: {
        readActiveManuscript: vi
          .fn()
          .mockResolvedValue({ ok: true, requestId: requestIds[0], value: snapshot }),
        saveActiveManuscript,
      },
      createRequestId: () => requestIds.shift() ?? crypto.randomUUID(),
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
      getState: () => state,
    });

    await controller.load();
    state = manuscriptWorkspaceReducer(state, {
      markdown: 'Submitted draft',
      type: 'manuscript-draft-changed',
    });
    const save = controller.save();
    expect(state).toMatchObject({ save: { status: 'saving', submittedDraft: 'Submitted draft' } });

    state = manuscriptWorkspaceReducer(state, {
      markdown: 'Newer local draft',
      type: 'manuscript-draft-changed',
    });
    resolveSave({
      ok: true,
      requestId: '22222222-2222-4222-8222-222222222222',
      value: {
        artifactId: snapshot.artifactId,
        projectId: snapshot.projectId,
        savedAt: '2026-07-12T19:00:00.000Z',
        status: 'saved',
        versionId: nextVersionId,
      },
    } as never);
    await save;

    expect(state).toMatchObject({
      draft: 'Newer local draft',
      manuscript: { content: 'Submitted draft', versionId: nextVersionId },
      save: { status: 'dirty' },
    });
    expect(saveActiveManuscript).toHaveBeenCalledWith({
      artifactId: snapshot.artifactId,
      baseVersionId: snapshot.versionId,
      content: 'Submitted draft',
      projectId: snapshot.projectId,
      protocolVersion: 1,
      requestId: '22222222-2222-4222-8222-222222222222',
    });
  });

  it('prevents parallel saves and ignores an in-flight save after clear', async () => {
    let state: ManuscriptWorkspaceState = INITIAL_MANUSCRIPT_WORKSPACE_STATE;
    let resolveSave!: (value: never) => void;
    const pendingSave = new Promise<never>((resolve) => {
      resolveSave = resolve;
    });
    const saveActiveManuscript = vi.fn(() => pendingSave);
    const controller = createManuscriptController({
      api: {
        readActiveManuscript: vi
          .fn()
          .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
        saveActiveManuscript,
      },
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
      getState: () => state,
    });

    await controller.load();
    state = manuscriptWorkspaceReducer(state, {
      markdown: 'Changed once',
      type: 'manuscript-draft-changed',
    });
    const first = controller.save();
    const second = controller.save();
    expect(saveActiveManuscript).toHaveBeenCalledOnce();

    controller.clear();
    resolveSave({
      ok: true,
      requestId: crypto.randomUUID(),
      value: {
        artifactId: snapshot.artifactId,
        projectId: snapshot.projectId,
        savedAt: '2026-07-12T19:00:00.000Z',
        status: 'saved',
        versionId: createArtifactVersionId(),
      },
    } as never);
    await Promise.all([first, second]);
    expect(state).toEqual({ status: 'idle' });
  });

  it('keeps bounded save failure recovery and blocks edits for unsafe project states', async () => {
    let state: ManuscriptWorkspaceState = INITIAL_MANUSCRIPT_WORKSPACE_STATE;
    const controller = createManuscriptController({
      api: {
        readActiveManuscript: vi
          .fn()
          .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
        saveActiveManuscript: vi.fn().mockResolvedValue({
          error: {
            code: 'STALE_VERSION',
            recoveryAction: 'reopen-project',
            requestId: crypto.randomUUID(),
          },
          ok: false,
        }),
      },
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
      getState: () => state,
    });

    await controller.load();
    state = manuscriptWorkspaceReducer(state, {
      markdown: 'Unsaved text',
      type: 'manuscript-draft-changed',
    });
    await controller.save();
    expect(state).toMatchObject({
      draft: 'Unsaved text',
      save: { reason: 'STALE_VERSION', recoveryAction: 'reopen-project', status: 'failed' },
    });

    const unavailable: ManuscriptWorkspaceState = {
      ...(state as Extract<ManuscriptWorkspaceState, { status: 'ready' }>),
      draft: snapshot.content,
      manuscript: { ...snapshot, availability: 'missing' },
      save: { status: 'saved' },
    };
    expect(
      manuscriptWorkspaceReducer(unavailable, {
        markdown: 'Should not be accepted',
        type: 'manuscript-draft-changed',
      }),
    ).toBe(unavailable);
  });
});
