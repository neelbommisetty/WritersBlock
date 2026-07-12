import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';

import {
  ProjectImportConfirmationError,
  projectImportConfirmation,
  scanProjectImport,
  type ProjectImportConfirmationRuntime,
  type ProjectImportCorrection,
  type ProjectImportIssue,
  type ProjectImportScanResult,
} from '@writers-block/project-import';

import {
  DirectoryGrantIdSchema,
  DirectorySelectionResultSchema,
  ImportCancellationResultSchema,
  ImportItemIdSchema,
  ImportPreviewIdSchema,
  ImportPreviewResultSchema,
  ProjectOperationResultSchema,
  RecentProjectResultSchema,
  type CancelImportRequest,
  type ConfirmImportRequest,
  type CreateProjectRequest,
  type DirectoryGrantId,
  type DirectorySelectionResult,
  type ImportCancellationResult,
  type ImportPreview,
  type ImportPreviewResult,
  type OnboardingError,
  type OpenProjectRequest,
  type OpenRecentProjectRequest,
  type PreviewImportRequest,
  type ProjectOperationResult,
  type ProjectSummary,
  type RecentProjectResult,
  type SelectDirectoryRequest,
} from '../contracts/project-onboarding.js';
import {
  ProjectLifecycleError,
  type ProjectLifecycleService,
} from './project-lifecycle-service.js';
import type { DesktopOperationalRecorder, ImportCounts } from './instrumentation/index.js';

type DirectoryPurpose = SelectDirectoryRequest['purpose'];

interface DirectoryGrant {
  readonly displayName: string;
  readonly path: string;
  readonly purpose: DirectoryPurpose;
}

interface StoredPreview {
  readonly counts: ImportCounts;
  readonly itemPaths: ReadonlyMap<string, string>;
  readonly scan: ProjectImportScanResult;
  readonly source: DirectoryGrant;
}

export interface NativeDirectoryDialog {
  selectDirectory(purpose: DirectoryPurpose): Promise<string | undefined>;
}

export interface ProjectOnboardingService {
  cancelImport(request: CancelImportRequest): Promise<ImportCancellationResult>;
  confirmImport(request: ConfirmImportRequest): Promise<ProjectOperationResult>;
  createProject(request: CreateProjectRequest): Promise<ProjectOperationResult>;
  dispose(): void;
  openProject(request: OpenProjectRequest): Promise<ProjectOperationResult>;
  openRecentProject(request: OpenRecentProjectRequest): Promise<RecentProjectResult>;
  previewImport(request: PreviewImportRequest): Promise<ImportPreviewResult>;
  selectDirectory(request: SelectDirectoryRequest): Promise<DirectorySelectionResult>;
}

export interface ProjectOnboardingServiceDependencies {
  readonly confirmation?: ProjectImportConfirmationRuntime;
  readonly dialog: NativeDirectoryDialog;
  readonly events?: Pick<
    DesktopOperationalRecorder,
    'beginDirectorySelection' | 'beginImportCancel' | 'beginImportConfirm' | 'beginImportPreview'
  >;
  readonly inspectDirectory?: (path: string) => void;
  readonly lifecycle: ProjectLifecycleService;
  readonly maxGrants?: number;
  readonly maxPreviews?: number;
  readonly nextGrantId?: () => string;
  readonly nextItemId?: () => string;
  readonly nextPreviewId?: () => string;
  readonly scan?: (path: string) => ProjectImportScanResult;
}

function onboardingFailure(
  requestId: string,
  code: OnboardingError['code'],
  recoveryAction: OnboardingError['recoveryAction'],
): { readonly error: OnboardingError; readonly ok: false } {
  return { error: { code, recoveryAction, requestId }, ok: false };
}

function mapFailure(requestId: string, error: unknown) {
  if (error instanceof ProjectLifecycleError) {
    return onboardingFailure(requestId, error.code, error.recoveryAction);
  }
  if (error instanceof ProjectImportConfirmationError) {
    switch (error.code) {
      case 'import-destination-exists':
        return onboardingFailure(requestId, 'DESTINATION_EXISTS', 'choose-another-folder');
      case 'import-source-changed':
      case 'import-publish-conflict':
        return onboardingFailure(requestId, 'IMPORT_CONFLICT', 'review-files');
      case 'import-cancelled':
        return onboardingFailure(requestId, 'IMPORT_CANCELLED', 'retry');
      case 'import-published-unverified':
        return onboardingFailure(requestId, 'PROJECT_CORRUPT', 'review-files');
      case 'import-plan-invalid':
      case 'import-staging-conflict':
        return onboardingFailure(requestId, 'IMPORT_CONFLICT', 'review-files');
      case 'import-io-failed':
        return onboardingFailure(requestId, 'DIRECTORY_UNAVAILABLE', 'retry');
    }
  }
  return onboardingFailure(requestId, 'INTERNAL_ERROR', 'retry');
}

function defaultInspectDirectory(path: string): void {
  if (!isAbsolute(path)) throw new Error('directory-invalid');
  const entry = lstatSync(path);
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('directory-invalid');
}

function addBounded<K, V>(values: Map<K, V>, key: K, value: V, maximum: number): void {
  while (values.size >= maximum) {
    const oldest = values.keys().next().value;
    if (oldest === undefined) break;
    values.delete(oldest);
  }
  values.set(key, value);
}

function proposedTarget(relativePath: string): string {
  return relativePath.toLowerCase().endsWith('.txt')
    ? `${relativePath.slice(0, -4)}.md`
    : relativePath;
}

function proposedTitle(label: string): string {
  const extension = label.lastIndexOf('.');
  const withoutExtension = extension > 0 ? label.slice(0, extension) : label;
  const title = withoutExtension.replaceAll(/[-_]+/gu, ' ').trim();
  return title.length === 0 ? 'Imported document' : title.slice(0, 240);
}

function issueForRenderer(issue: ProjectImportIssue): ImportPreview['issues'][number] | undefined {
  const code = (() => {
    switch (issue.code) {
      case 'inaccessible-entry':
        return 'file-inaccessible' as const;
      case 'malformed-file':
        return 'invalid-utf8' as const;
      case 'portable-path-collision':
        return 'portable-path-collision' as const;
      case 'oversize-file':
        return 'oversize-file' as const;
      case 'scan-limit-exceeded':
        return 'scan-limit-exceeded' as const;
      case 'symlink-entry':
        return 'unsafe-entry' as const;
      case 'empty-file':
        return 'empty-file' as const;
      case 'empty-source':
        return 'empty-source' as const;
      case 'unsupported-file':
        return 'unsupported-file' as const;
      case 'duplicate-content':
        return 'duplicate-content' as const;
    }
  })();
  if (code === undefined) return undefined;
  return { code, sourceLabels: [...issue.labels].slice(0, 8) };
}

function uncertainties(
  candidate: ProjectImportScanResult['candidates'][number],
  issues: readonly ProjectImportIssue[],
): ImportPreview['items'][number]['uncertainties'] {
  const values: ImportPreview['items'][number]['uncertainties'][number][] = [];
  if (candidate.typeConfidence === 'uncertain') values.push('ambiguous-type');
  if (candidate.kind === 'plain-text') values.push('plain-text-conversion');
  if (
    issues.some(
      (issue) =>
        issue.code === 'duplicate-content' && issue.relativePaths?.includes(candidate.relativePath),
    )
  ) {
    values.push('duplicate-content');
  }
  if (
    issues.some(
      (issue) =>
        issue.code === 'portable-path-collision' &&
        issue.relativePaths?.includes(candidate.relativePath),
    )
  ) {
    values.push('duplicate-target-path');
  }
  return values;
}

function destinationPath(parent: string, name: string): string {
  const root = resolve(parent);
  const destination = resolve(root, name);
  if (dirname(destination) !== root || destination !== join(root, name)) {
    throw new ProjectImportConfirmationError('import-plan-invalid');
  }
  return destination;
}

export function createProjectOnboardingService({
  confirmation = projectImportConfirmation,
  dialog,
  events,
  inspectDirectory = defaultInspectDirectory,
  lifecycle,
  maxGrants = 64,
  maxPreviews = 16,
  nextGrantId = randomUUID,
  nextItemId = randomUUID,
  nextPreviewId = randomUUID,
  scan = scanProjectImport,
}: ProjectOnboardingServiceDependencies): ProjectOnboardingService {
  if (
    !Number.isSafeInteger(maxGrants) ||
    maxGrants < 1 ||
    !Number.isSafeInteger(maxPreviews) ||
    maxPreviews < 1
  ) {
    throw new TypeError('project-onboarding-limit-invalid');
  }
  const grants = new Map<DirectoryGrantId, DirectoryGrant>();
  const previews = new Map<string, StoredPreview>();
  const confirmations = new Map<
    string,
    { readonly controller: AbortController; readonly settled: Promise<boolean> }
  >();
  let dialogTail = Promise.resolve();
  let mutationTail = Promise.resolve();
  let disposed = false;

  const enqueueMutation = <T>(operation: () => Promise<T> | T): Promise<T> => {
    const result = mutationTail.then(operation, operation);
    mutationTail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };

  const takeGrant = (id: DirectoryGrantId, purpose: DirectoryPurpose): DirectoryGrant => {
    const grant = grants.get(id);
    grants.delete(id);
    if (disposed || grant === undefined || grant.purpose !== purpose) {
      throw new ProjectLifecycleError('DIRECTORY_UNAVAILABLE', 'choose-another-folder');
    }
    return grant;
  };

  const takePreview = (id: string): StoredPreview => {
    const preview = previews.get(id);
    previews.delete(id);
    if (disposed || preview === undefined) {
      throw new ProjectLifecycleError('SOURCE_INVALID', 'review-files');
    }
    return preview;
  };

  return {
    async cancelImport(request) {
      const attempt = events?.beginImportCancel();
      try {
        const active = confirmations.get(request.targetRequestId);
        active?.controller.abort();
        const cancelled = (await active?.settled) ?? false;
        const result = ImportCancellationResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value: { cancelled },
        });
        attempt?.succeeded(cancelled);
        return result;
      } catch (error) {
        const result = ImportCancellationResultSchema.parse(mapFailure(request.requestId, error));
        if (!result.ok) attempt?.failed(result.error.code);
        return result;
      }
    },
    async confirmImport(request) {
      const attempt = events?.beginImportConfirm();
      if (disposed || confirmations.size > 0) {
        const result = ProjectOperationResultSchema.parse(
          onboardingFailure(request.requestId, 'IMPORT_CONFLICT', 'retry'),
        );
        if (!result.ok) attempt?.failed(result.error.code);
        return result;
      }

      const controller = new AbortController();
      let markSettled!: (cancelled: boolean) => void;
      const settled = new Promise<boolean>((resolveSettled) => {
        markSettled = resolveSettled;
      });
      confirmations.set(request.requestId, { controller, settled });

      return enqueueMutation(async () => {
        let cancelled = false;
        try {
          if (disposed || controller.signal.aborted) {
            throw new ProjectImportConfirmationError('import-cancelled');
          }
          const preview = takePreview(request.previewId);
          const parent = takeGrant(request.destinationGrantId, 'import-destination');
          const corrections: ProjectImportCorrection[] = [];
          const usedIds = new Set<string>();
          for (const correction of request.corrections) {
            const sourceRelativePath = preview.itemPaths.get(correction.id);
            if (sourceRelativePath === undefined || usedIds.has(correction.id)) {
              throw new ProjectImportConfirmationError('import-plan-invalid');
            }
            usedIds.add(correction.id);
            corrections.push({
              artifactType: correction.artifactType,
              included: correction.included,
              order: correction.order,
              sourceRelativePath,
              targetRelativePath: correction.targetRelativePath,
              title: correction.title,
            });
          }
          if (usedIds.size !== preview.itemPaths.size) {
            throw new ProjectImportConfirmationError('import-plan-invalid');
          }
          const plan = confirmation.prepare({
            corrections,
            destinationDirectory: destinationPath(parent.path, request.destinationName),
            preview: preview.scan,
            projectDescription: request.projectDescription,
            projectName: request.projectName,
            sourceDirectory: preview.source.path,
          });
          const imported = await confirmation.execute(plan, { signal: controller.signal });
          let summary: ProjectSummary;
          try {
            summary = lifecycle.activateImported(plan.destinationDirectory);
          } catch {
            attempt?.succeeded(imported.projectId, preview.counts);
            return ProjectOperationResultSchema.parse(
              onboardingFailure(request.requestId, 'IMPORT_PUBLISHED', 'open-published-project'),
            );
          }
          const result = ProjectOperationResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: summary,
          });
          attempt?.succeeded(summary.id, preview.counts);
          return result;
        } catch (error) {
          const result = ProjectOperationResultSchema.parse(mapFailure(request.requestId, error));
          cancelled = !result.ok && result.error.code === 'IMPORT_CANCELLED';
          if (!result.ok) attempt?.failed(result.error.code);
          return result;
        } finally {
          confirmations.delete(request.requestId);
          markSettled(cancelled);
        }
      });
    },
    async createProject(request) {
      return enqueueMutation(() => {
        try {
          const grant = takeGrant(request.directoryGrantId, 'create');
          const summary = lifecycle.create({
            description: request.description,
            directoryPath: grant.path,
            name: request.name,
          });
          return ProjectOperationResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: summary,
          });
        } catch (error) {
          return ProjectOperationResultSchema.parse(mapFailure(request.requestId, error));
        }
      });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      grants.clear();
      previews.clear();
      for (const active of confirmations.values()) active.controller.abort();
    },
    async openProject(request) {
      return enqueueMutation(() => {
        try {
          const grant = takeGrant(request.directoryGrantId, 'open');
          const summary = lifecycle.open(grant.path);
          return ProjectOperationResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: summary,
          });
        } catch (error) {
          return ProjectOperationResultSchema.parse(mapFailure(request.requestId, error));
        }
      });
    },
    async openRecentProject(request) {
      return enqueueMutation(() => {
        try {
          return RecentProjectResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: lifecycle.openRecent() ?? null,
          });
        } catch (error) {
          return RecentProjectResultSchema.parse(mapFailure(request.requestId, error));
        }
      });
    },
    previewImport(request) {
      const attempt = events?.beginImportPreview();
      return Promise.resolve().then(() => {
        try {
          const source = takeGrant(request.directoryGrantId, 'import');
          const privateScan = scan(source.path);
          const previewId = ImportPreviewIdSchema.parse(nextPreviewId());
          const itemPaths = new Map<string, string>();
          const items = privateScan.candidates.map((candidate, order) => {
            const id = ImportItemIdSchema.parse(nextItemId());
            itemPaths.set(id, candidate.relativePath);
            const itemUncertainties = uncertainties(candidate, privateScan.issues);
            return {
              artifactType: candidate.artifactType,
              id,
              included: !itemUncertainties.includes('duplicate-content'),
              order,
              sourceKind: candidate.kind,
              sourceLabel: candidate.label,
              targetRelativePath: proposedTarget(candidate.relativePath),
              title: proposedTitle(candidate.label),
              uncertainties: itemUncertainties,
            };
          });
          const safeIssues = privateScan.issues
            .map(issueForRenderer)
            .filter((value): value is NonNullable<typeof value> => value !== undefined);
          const counts = {
            included: items.filter(({ included }) => included).length,
            issues: safeIssues.length,
            supported: items.length,
          };
          const preview = ImportPreviewResultSchema.parse({
            ok: true,
            requestId: request.requestId,
            value: {
              counts,
              issues: safeIssues,
              items,
              previewId,
              source: { displayName: source.displayName, grantId: request.directoryGrantId },
            },
          });
          addBounded(
            previews,
            previewId,
            { counts, itemPaths, scan: privateScan, source },
            maxPreviews,
          );
          attempt?.succeeded(counts);
          return preview;
        } catch (error) {
          const result = ImportPreviewResultSchema.parse(mapFailure(request.requestId, error));
          if (!result.ok) attempt?.failed(result.error.code);
          return result;
        }
      });
    },
    async selectDirectory(request) {
      const attempt = events?.beginDirectorySelection(request.purpose);
      const operation = dialogTail.then(async () => {
        if (disposed) throw new ProjectLifecycleError('DIRECTORY_UNAVAILABLE', 'retry');
        const selected = await dialog.selectDirectory(request.purpose);
        if (selected === undefined) return null;
        inspectDirectory(selected);
        const displayName = basename(selected);
        const grantId = DirectoryGrantIdSchema.parse(nextGrantId());
        addBounded(
          grants,
          grantId,
          { displayName, path: selected, purpose: request.purpose },
          maxGrants,
        );
        return { displayName, grantId };
      });
      dialogTail = operation.then(
        () => undefined,
        () => undefined,
      );
      try {
        const value = await operation;
        const result = DirectorySelectionResultSchema.parse({
          ok: true,
          requestId: request.requestId,
          value,
        });
        attempt?.succeeded(value !== null);
        return result;
      } catch (error) {
        const result = DirectorySelectionResultSchema.parse(mapFailure(request.requestId, error));
        if (!result.ok) attempt?.failed(result.error.code);
        return result;
      }
    },
  };
}
