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
  it('loads the active snapshot and keeps draft and selection ephemeral', async () => {
    let state = INITIAL_MANUSCRIPT_WORKSPACE_STATE;
    const api = {
      readActiveManuscript: vi
        .fn()
        .mockResolvedValue({ ok: true, requestId: crypto.randomUUID(), value: snapshot }),
    };
    const controller = createManuscriptController({
      api,
      createRequestId: () => '11111111-1111-4111-8111-111111111111',
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
    });

    await controller.load();
    expect(state).toMatchObject({ draft: snapshot.content, status: 'ready' });
    state = manuscriptWorkspaceReducer(state, {
      markdown: 'Changed',
      type: 'manuscript-draft-changed',
    });
    state = manuscriptWorkspaceReducer(state, {
      selection: { end: 7, start: 0, text: 'Changed', unit: 'utf16-code-unit' },
      type: 'manuscript-selection-changed',
    });
    expect(state).toMatchObject({ draft: 'Changed', selection: { end: 7, start: 0 } });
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
      api: { readActiveManuscript: vi.fn(() => pending) },
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
    });
    const load = controller.load();
    controller.clear();
    resolve({ ok: true, requestId: crypto.randomUUID(), value: snapshot } as never);
    await load;
    expect(state).toEqual({ status: 'idle' });

    const failing = createManuscriptController({
      api: { readActiveManuscript: vi.fn().mockRejectedValue(new Error('/private/secret.md')) },
      dispatch: (action) => {
        state = manuscriptWorkspaceReducer(state, action);
      },
    });
    await failing.load();
    expect(state).toMatchObject({ reason: 'UNEXPECTED_FAILURE', status: 'failed' });
    expect(JSON.stringify(state)).not.toContain('secret');
  });
});
