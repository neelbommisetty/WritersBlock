import { TimestampSchema, hashContent } from '@writers-block/writing-project-domain';
import {
  ProjectImportConfirmationError,
  type PreparedProjectImportPlan,
  type ProjectImportConfirmationRuntime,
  type ProjectImportScanResult,
} from '@writers-block/project-import';
import { describe, expect, it, vi } from 'vitest';

import type { ProjectSummary } from '../../src/contracts/project-onboarding.js';
import type { ProjectLifecycleService } from '../../src/main/project-lifecycle-service.js';
import {
  createProjectOnboardingService,
  type NativeDirectoryDialog,
} from '../../src/main/project-onboarding-service.js';

const IDS = {
  confirm: '00000000-0000-4000-8000-000000000001',
  destinationGrant: '00000000-0000-4000-8000-000000000002',
  item: '00000000-0000-4000-8000-000000000003',
  preview: '00000000-0000-4000-8000-000000000004',
  request: '00000000-0000-4000-8000-000000000005',
  sourceGrant: '00000000-0000-4000-8000-000000000006',
} as const;

const SUMMARY: ProjectSummary = {
  artifactCount: 1,
  description: null,
  id: 'project_018f2a4b-3c5d-7e6f-8a9b-500000000001' as ProjectSummary['id'],
  missingArtifactCount: 0,
  name: 'Northbound',
  reconciliationStatus: 'clean',
  startupStatus: 'normal',
  updatedAt: TimestampSchema.parse('2026-07-12T07:00:00.000Z'),
};

const SCAN: ProjectImportScanResult = {
  candidates: [
    {
      artifactType: 'manuscript',
      byteLength: 22,
      content: 'Private manuscript text',
      contentHash: hashContent('Private manuscript text'),
      kind: 'plain-text',
      label: 'chapter-one.txt',
      relativePath: 'draft/chapter-one.txt',
      typeConfidence: 'uncertain',
    },
  ],
  issues: [{ code: 'unsupported-file', labels: ['cover.psd'] }],
};

function lifecycle(): ProjectLifecycleService {
  return {
    activateImported: vi.fn(() => SUMMARY),
    close: vi.fn(),
    create: vi.fn(() => SUMMARY),
    open: vi.fn(() => SUMMARY),
    openRecent: vi.fn(() => SUMMARY),
  };
}

function request(requestId: string = IDS.request) {
  return { protocolVersion: 1 as const, requestId };
}

describe('project onboarding service', () => {
  it('serializes native selection, treats cancellation as success, and consumes grants once', async () => {
    let releaseFirst!: () => void;
    const first = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let calls = 0;
    const selectDirectory = vi.fn(async () => {
      calls += 1;
      if (calls === 1) {
        await first;
        return undefined;
      }
      return '/private/Novel';
    });
    const dialog: NativeDirectoryDialog = {
      selectDirectory,
    };
    const service = createProjectOnboardingService({
      dialog,
      inspectDirectory: vi.fn(),
      lifecycle: lifecycle(),
      nextGrantId: () => IDS.sourceGrant,
    });

    const firstSelection = service.selectDirectory({
      ...request(),
      purpose: 'import',
    });
    const secondSelection = service.selectDirectory({
      ...request(IDS.confirm),
      purpose: 'open',
    });
    await Promise.resolve();
    expect(selectDirectory).toHaveBeenCalledTimes(1);
    releaseFirst();
    await expect(firstSelection).resolves.toEqual({
      ok: true,
      requestId: IDS.request,
      value: null,
    });
    const selected = await secondSelection;
    expect(selected).toMatchObject({ ok: true, value: { displayName: 'Novel' } });
    if (!selected.ok || selected.value === null) throw new Error('Expected directory grant');

    await expect(
      service.openProject({
        ...request(),
        directoryGrantId: selected.value.grantId,
      }),
    ).resolves.toMatchObject({ ok: true });
    await expect(
      service.openProject({
        ...request(IDS.confirm),
        directoryGrantId: selected.value.grantId,
      }),
    ).resolves.toMatchObject({
      error: { code: 'DIRECTORY_UNAVAILABLE' },
      ok: false,
    });
  });

  it('keeps scan secrets in main and maps opaque corrections into an atomic destination', async () => {
    const selectedPaths = ['/private/source', '/private/projects'];
    const prepare = vi.fn<ProjectImportConfirmationRuntime['prepare']>(
      (input) =>
        ({ destinationDirectory: input.destinationDirectory }) as PreparedProjectImportPlan,
    );
    const execute = vi.fn<ProjectImportConfirmationRuntime['execute']>(() =>
      Promise.resolve({ artifactIds: [], projectId: SUMMARY.id }),
    );
    const activateImported = vi.fn(() => SUMMARY);
    const projectLifecycle = { ...lifecycle(), activateImported };
    const service = createProjectOnboardingService({
      confirmation: { execute, prepare } as ProjectImportConfirmationRuntime,
      dialog: { selectDirectory: vi.fn(() => Promise.resolve(selectedPaths.shift())) },
      inspectDirectory: vi.fn(),
      lifecycle: projectLifecycle,
      nextGrantId: (() => {
        const values = [IDS.sourceGrant, IDS.destinationGrant];
        return () => values.shift()!;
      })(),
      nextItemId: () => IDS.item,
      nextPreviewId: () => IDS.preview,
      scan: () => SCAN,
    });

    const source = await service.selectDirectory({ ...request(), purpose: 'import' });
    if (!source.ok || source.value === null) throw new Error('Expected source grant');
    const preview = await service.previewImport({
      ...request(IDS.confirm),
      directoryGrantId: source.value.grantId,
    });
    expect(preview).toMatchObject({
      ok: true,
      value: {
        counts: { included: 1, issues: 1, supported: 1 },
        issues: [{ code: 'unsupported-file', sourceLabels: ['cover.psd'] }],
        items: [
          {
            id: IDS.item,
            sourceLabel: 'chapter-one.txt',
            targetRelativePath: 'draft/chapter-one.md',
            uncertainties: ['ambiguous-type', 'plain-text-conversion'],
          },
        ],
      },
    });
    expect(JSON.stringify(preview)).not.toContain('/private/source');
    expect(JSON.stringify(preview)).not.toContain('Private manuscript text');
    expect(JSON.stringify(preview)).not.toContain(SCAN.candidates[0].contentHash);
    if (!preview.ok) throw new Error('Expected preview');

    const destination = await service.selectDirectory({
      ...request(),
      purpose: 'import-destination',
    });
    if (!destination.ok || destination.value === null) throw new Error('Expected destination');
    const result = await service.confirmImport({
      ...request(IDS.confirm),
      corrections: preview.value.items.map(({ artifactType, id, included, order, title }) => ({
        artifactType,
        id,
        included,
        order,
        targetRelativePath: 'manuscript/opening.md' as const,
        title,
      })),
      destinationGrantId: destination.value.grantId,
      destinationName: 'Imported Novel',
      previewId: preview.value.previewId,
      projectDescription: null,
      projectName: 'Northbound',
    });

    expect(result).toEqual({ ok: true, requestId: IDS.confirm, value: SUMMARY });
    expect(prepare).toHaveBeenCalledWith(
      expect.objectContaining({
        destinationDirectory: '/private/projects/Imported Novel',
        sourceDirectory: '/private/source',
      }),
    );
    const preparedCorrection = prepare.mock.calls[0]?.[0].corrections[0];
    expect(preparedCorrection).toEqual({
      artifactType: 'manuscript',
      included: true,
      order: 0,
      sourceRelativePath: 'draft/chapter-one.txt',
      targetRelativePath: 'manuscript/opening.md',
      title: 'chapter one',
    });
    expect(preparedCorrection).not.toHaveProperty('id');
    expect(activateImported).toHaveBeenCalledWith('/private/projects/Imported Novel');
  });

  it('reports a verified published import distinctly when active-project adoption fails', async () => {
    const selectedPaths = ['/private/source', '/private/projects'];
    const service = createProjectOnboardingService({
      confirmation: {
        execute: () => Promise.resolve({ artifactIds: [], projectId: SUMMARY.id }),
        prepare: (input) =>
          ({ destinationDirectory: input.destinationDirectory }) as PreparedProjectImportPlan,
      },
      dialog: { selectDirectory: () => Promise.resolve(selectedPaths.shift()) },
      inspectDirectory: vi.fn(),
      lifecycle: {
        ...lifecycle(),
        activateImported() {
          throw new Error('private active store close failure');
        },
      },
      nextGrantId: (() => {
        const values = [IDS.sourceGrant, IDS.destinationGrant];
        return () => values.shift()!;
      })(),
      nextItemId: () => IDS.item,
      nextPreviewId: () => IDS.preview,
      scan: () => SCAN,
    });
    const source = await service.selectDirectory({ ...request(), purpose: 'import' });
    if (!source.ok || source.value === null) throw new Error('Expected source');
    const preview = await service.previewImport({
      ...request(),
      directoryGrantId: source.value.grantId,
    });
    if (!preview.ok) throw new Error('Expected preview');
    const destination = await service.selectDirectory({
      ...request(),
      purpose: 'import-destination',
    });
    if (!destination.ok || destination.value === null) throw new Error('Expected destination');

    const result = await service.confirmImport({
      ...request(IDS.confirm),
      corrections: preview.value.items.map((item) => ({
        artifactType: item.artifactType,
        id: item.id,
        included: item.included,
        order: item.order,
        targetRelativePath: item.targetRelativePath,
        title: item.title,
      })),
      destinationGrantId: destination.value.grantId,
      destinationName: 'Imported Novel',
      previewId: preview.value.previewId,
      projectDescription: null,
      projectName: 'Northbound',
    });

    expect(result).toEqual({
      error: {
        code: 'IMPORT_PUBLISHED',
        recoveryAction: 'open-published-project',
        requestId: IDS.confirm,
      },
      ok: false,
    });
    expect(JSON.stringify(result)).not.toContain('private active store close failure');
  });

  it('aborts a correlated confirmation and waits for cleanup before acknowledging cancel', async () => {
    let started!: () => void;
    const executing = new Promise<void>((resolve) => {
      started = resolve;
    });
    const execute = vi.fn(
      (_plan: PreparedProjectImportPlan, options?: { readonly signal?: AbortSignal }) =>
        new Promise<never>((_resolve, reject) => {
          started();
          options?.signal?.addEventListener(
            'abort',
            () => reject(new ProjectImportConfirmationError('import-cancelled')),
            { once: true },
          );
        }),
    );
    const service = createProjectOnboardingService({
      confirmation: {
        execute,
        prepare: (input) =>
          ({ destinationDirectory: input.destinationDirectory }) as PreparedProjectImportPlan,
      },
      dialog: {
        selectDirectory: vi.fn((purpose) =>
          Promise.resolve(purpose === 'import' ? '/private/source' : '/private/projects'),
        ),
      },
      inspectDirectory: vi.fn(),
      lifecycle: lifecycle(),
      nextGrantId: (() => {
        const values = [IDS.sourceGrant, IDS.destinationGrant];
        return () => values.shift()!;
      })(),
      nextItemId: () => IDS.item,
      nextPreviewId: () => IDS.preview,
      scan: () => SCAN,
    });
    const source = await service.selectDirectory({ ...request(), purpose: 'import' });
    if (!source.ok || source.value === null) throw new Error('Expected source');
    const preview = await service.previewImport({
      ...request(),
      directoryGrantId: source.value.grantId,
    });
    if (!preview.ok) throw new Error('Expected preview');
    const destination = await service.selectDirectory({
      ...request(),
      purpose: 'import-destination',
    });
    if (!destination.ok || destination.value === null) throw new Error('Expected destination');

    const confirmation = service.confirmImport({
      ...request(IDS.confirm),
      corrections: preview.value.items.map((item) => ({
        artifactType: item.artifactType,
        id: item.id,
        included: item.included,
        order: item.order,
        targetRelativePath: item.targetRelativePath,
        title: item.title,
      })),
      destinationGrantId: destination.value.grantId,
      destinationName: 'Imported Novel',
      previewId: preview.value.previewId,
      projectDescription: null,
      projectName: 'Northbound',
    });
    await executing;
    const cancellation = service.cancelImport({
      ...request(),
      targetRequestId: IDS.confirm,
    });

    await expect(confirmation).resolves.toMatchObject({
      error: { code: 'IMPORT_CANCELLED' },
      ok: false,
    });
    await expect(cancellation).resolves.toEqual({
      ok: true,
      requestId: IDS.request,
      value: { cancelled: true },
    });
  });
});
