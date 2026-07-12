import {
  ArtifactSchema,
  ArtifactVersionSchema,
  TimestampSchema,
  createDecisionId,
  createArtifactVersionId,
  hashContent,
  type ArtifactId,
  type ArtifactVersionId,
  type ProjectId,
  type RevisionProposal,
  type RevisionProposalId,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';
import {
  ProjectStoreError,
  type RecordAgentExchangeCommand,
  type WritingProjectStore,
} from '@writers-block/writing-project-store';

import {
  ArtifactSnapshotSchema,
  MAX_RENDERER_ARTIFACT_CHARACTERS,
  ProjectArtifactInventoryStateSchema,
  type ArtifactSnapshot,
  type ProjectArtifactInventoryState,
  type SaveArtifactValue,
} from '../contracts/artifact-workspace.js';
import { ProjectSummarySchema, type ProjectSummary } from '../contracts/project-onboarding.js';
import type { DecideProposalResult } from '../contracts/collaboration.js';
import {
  MAX_ARTIFACT_VERSION_SUMMARIES,
  type ArtifactVersionSummary,
  type RestoreArtifactVersionResult,
} from '../contracts/artifact-history.js';
import { createProjectReadTools, type ProjectReadTools } from './agent-tools/project-read-tools.js';

export interface ProjectSession {
  activate(store: WritingProjectStore): ProjectSummary;
  close(): void;
  createProjectReadTools(projectId: ProjectId): ProjectReadTools;
  current(): ProjectSummary | undefined;
  decideProposal(input: DecideProposalInput): Promise<ProjectProposalDecisionValue>;
  hasPendingSave(): boolean;
  listProjectArtifacts(): ProjectArtifactInventoryState;
  listArtifactVersions?(input: ReadArtifactInput): ProjectArtifactVersionHistory;
  recordAgentExchange(projectId: ProjectId, command: RecordAgentExchangeCommand): Promise<void>;
  readArtifact(input: ReadArtifactInput): ArtifactSnapshot;
  saveArtifact(input: SaveArtifactInput): Promise<SaveArtifactValue>;
  restoreArtifactVersion?(
    input: RestoreArtifactVersionInput,
  ): Promise<ProjectRestoreArtifactVersionValue>;
  waitForPendingSaves(): Promise<void>;
}

export interface ReadArtifactInput {
  readonly artifactId: ArtifactId;
  readonly projectId: ProjectId;
}

export interface SaveArtifactInput extends ReadArtifactInput {
  readonly baseVersionId: ArtifactVersionId;
  readonly content: string;
}

export interface RestoreArtifactVersionInput extends ReadArtifactInput {
  readonly expectedCurrentVersionId: ArtifactVersionId;
  readonly sourceVersionId: ArtifactVersionId;
}

export type ProjectRestoreArtifactVersionValue = Extract<
  RestoreArtifactVersionResult,
  { ok: true }
>['value'];

export interface ProjectArtifactVersionHistory {
  readonly artifactId: ArtifactId;
  readonly currentVersionId: ArtifactVersionId;
  readonly projectId: ProjectId;
  readonly truncated: boolean;
  readonly versions: readonly ArtifactVersionSummary[];
}

export interface DecideProposalInput {
  readonly action: 'accept' | 'reject';
  readonly projectId: ProjectId;
  readonly proposalId: RevisionProposalId;
  readonly reason?: string | null;
}

export type ProjectProposalDecisionValue = Extract<DecideProposalResult, { ok: true }>['value'];

export type ProjectSessionArtifactErrorCode =
  | 'ARTIFACT_UNAVAILABLE'
  | 'INTERNAL_ERROR'
  | 'NO_ACTIVE_PROJECT'
  | 'PROJECT_NEEDS_REVIEW'
  | 'PROPOSAL_ALREADY_DECIDED'
  | 'PROPOSAL_NOT_ACCEPTABLE'
  | 'PROPOSAL_NOT_FOUND'
  | 'RECOVERY_REQUIRED'
  | 'SAVE_CONFLICT'
  | 'SOURCE_IS_CURRENT'
  | 'SOURCE_VERSION_UNAVAILABLE'
  | 'STALE_PROJECT'
  | 'STALE_PROPOSAL'
  | 'STALE_VERSION';

export class ProjectSessionArtifactError extends Error {
  constructor(readonly code: ProjectSessionArtifactErrorCode) {
    super(code);
    this.name = 'ProjectSessionArtifactError';
  }
}

export interface ProjectSessionDependencies {
  readonly nextVersionId?: () => ArtifactVersionId;
  readonly now?: () => string;
}

function completedProposalDecision(
  graph: WritingProjectGraph,
  proposal: RevisionProposal,
  action: DecideProposalInput['action'],
  outcome: ProjectProposalDecisionValue['outcome'],
): ProjectProposalDecisionValue | undefined {
  if (proposal.status !== 'accepted' && proposal.status !== 'rejected') return undefined;
  if (proposal.status !== (action === 'accept' ? 'accepted' : 'rejected')) {
    throw new ProjectSessionArtifactError('PROPOSAL_ALREADY_DECIDED');
  }
  if (action === 'reject') {
    return {
      action: 'reject',
      outcome,
      proposalId: proposal.id,
      proposalStatus: 'rejected',
    };
  }
  const version = graph.artifactVersions.find(
    ({ origin }) => origin.type === 'proposal-acceptance' && origin.proposalId === proposal.id,
  );
  if (version === undefined) throw new ProjectSessionArtifactError('INTERNAL_ERROR');
  return {
    action: 'accept',
    artifactId: proposal.targetArtifactId,
    outcome,
    proposalId: proposal.id,
    proposalStatus: 'accepted',
    versionId: version.id,
  };
}

function summarize(store: WritingProjectStore): ProjectSummary {
  const project = store.projects.get();
  return ProjectSummarySchema.parse({
    artifactCount: store.artifacts.list().length,
    description: project.description,
    id: project.id,
    missingArtifactCount: store.artifactFiles.list().filter(({ status }) => status === 'missing')
      .length,
    name: project.name,
    reconciliationStatus: store.reconciliation.status,
    startupStatus: store.startup.status,
    updatedAt: project.updatedAt,
  });
}

function projectState(store: WritingProjectStore): 'needs-review' | 'ready' {
  return store.reconciliation.status === 'needs-review' ? 'needs-review' : 'ready';
}

function compareText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function listProjectArtifacts(store: WritingProjectStore): ProjectArtifactInventoryState {
  const project = store.projects.get();
  const availability = new Map(
    store.artifactFiles.list().map((state) => [state.artifactId, state.status]),
  );
  const artifacts = store.artifacts
    .list()
    .filter((artifact) => artifact.lifecycleStatus === 'active')
    .sort(
      (left, right) =>
        compareText(left.artifactType.key, right.artifactType.key) ||
        compareText(left.title, right.title) ||
        compareText(left.id, right.id),
    )
    .map((artifact) => {
      const fileAvailability = availability.get(artifact.id);
      if (fileAvailability === undefined) throw new Error('Artifact file state is unavailable.');
      return {
        artifactId: artifact.id,
        artifactType: artifact.artifactType,
        availability: fileAvailability,
        title: artifact.title,
      };
    });
  return ProjectArtifactInventoryStateSchema.parse({
    artifacts,
    projectId: project.id,
    projectState: projectState(store),
    status: 'ready',
  });
}

function readArtifact(store: WritingProjectStore, input: ReadArtifactInput): ArtifactSnapshot {
  const project = store.projects.get();
  if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
  const artifact = store.artifacts.get(input.artifactId);
  if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
    throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
  }
  const fileAvailability = store.artifactFiles.get(artifact.id)?.status;
  if (fileAvailability === undefined) throw new Error('Artifact file state is unavailable.');
  const version = store.artifacts.getVersion(artifact.currentVersionId);
  if (version === undefined || version.artifactId !== artifact.id) {
    throw new Error('Artifact version is unavailable.');
  }
  const identity = {
    artifactId: artifact.id,
    artifactType: artifact.artifactType,
    availability: fileAvailability,
    projectId: project.id,
    projectState: projectState(store),
    title: artifact.title,
    versionId: version.id,
  };
  if (version.content.length > MAX_RENDERER_ARTIFACT_CHARACTERS) {
    return ArtifactSnapshotSchema.parse({ ...identity, status: 'too-large' });
  }
  return ArtifactSnapshotSchema.parse({ ...identity, content: version.content, status: 'ready' });
}

function listArtifactVersions(
  store: WritingProjectStore,
  input: ReadArtifactInput,
): ProjectArtifactVersionHistory {
  const project = store.projects.get();
  if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
  const artifact = store.artifacts.get(input.artifactId);
  if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
    throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
  }
  const allVersions = [...store.artifacts.listVersions(artifact.id)].sort(
    (left, right) => right.ordinal - left.ordinal,
  );
  const ordinalById = new Map(allVersions.map((version) => [version.id, version.ordinal]));
  const selectedVersions = allVersions.slice(0, MAX_ARTIFACT_VERSION_SUMMARIES);
  const currentVersion = allVersions.find((version) => version.id === artifact.currentVersionId);
  if (currentVersion === undefined) throw new ProjectSessionArtifactError('INTERNAL_ERROR');
  if (!selectedVersions.some((version) => version.id === currentVersion.id)) {
    selectedVersions[selectedVersions.length - 1] = currentVersion;
    selectedVersions.sort((left, right) => right.ordinal - left.ordinal);
  }
  const versions = selectedVersions.map((version) => {
    const sourceOrdinal =
      version.origin.type === 'restore' || version.origin.type === 'undo'
        ? ordinalById.get(version.origin.sourceVersionId)
        : undefined;
    if (
      (version.origin.type === 'restore' || version.origin.type === 'undo') &&
      sourceOrdinal === undefined
    ) {
      throw new ProjectSessionArtifactError('INTERNAL_ERROR');
    }
    const source =
      version.origin.type === 'restore' || version.origin.type === 'undo'
        ? {
            sourceOrdinal: sourceOrdinal!,
            type: version.origin.type,
          }
        : { type: version.origin.type };
    return {
      createdAt: version.createdAt,
      current: version.id === artifact.currentVersionId,
      ordinal: version.ordinal,
      source,
      versionId: version.id,
    } satisfies ArtifactVersionSummary;
  });
  return {
    artifactId: artifact.id,
    currentVersionId: artifact.currentVersionId,
    projectId: project.id,
    truncated: allVersions.length > versions.length,
    versions,
  };
}

export function createProjectSession({
  nextVersionId = createArtifactVersionId,
  now = () => new Date().toISOString(),
}: ProjectSessionDependencies = {}): ProjectSession {
  let active: WritingProjectStore | undefined;
  const pendingClose = new Set<WritingProjectStore>();
  const pendingSaves = new Set<Promise<void>>();

  const closeRejected = (store: WritingProjectStore): void => {
    try {
      store.close();
    } catch {
      pendingClose.add(store);
    }
  };

  return {
    activate(store) {
      pendingClose.delete(store);
      let summary: ProjectSummary;
      try {
        summary = summarize(store);
      } catch (error) {
        if (store !== active) closeRejected(store);
        throw error;
      }
      if (store === active) return summary;
      if (active !== undefined) {
        try {
          active.close();
        } catch (error) {
          closeRejected(store);
          throw error;
        }
      }
      active = store;
      return summary;
    },
    close() {
      let firstFailure: unknown;
      if (active !== undefined) {
        try {
          active.close();
          active = undefined;
        } catch (error) {
          firstFailure = error;
        }
      }
      for (const store of pendingClose) {
        try {
          store.close();
          pendingClose.delete(store);
        } catch (error) {
          firstFailure ??= error;
        }
      }
      if (firstFailure instanceof Error) throw firstFailure;
      if (firstFailure !== undefined) throw new Error('Project session close failed.');
    },
    createProjectReadTools(projectId) {
      return createProjectReadTools({ getActiveStore: () => active, projectId });
    },
    current() {
      return active === undefined ? undefined : summarize(active);
    },
    async decideProposal(input) {
      const store = active;
      if (store === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      const project = store.projects.get();
      if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
      if (store.reconciliation.status === 'needs-review') {
        throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
      }
      const graph = store.readGraph();
      const proposal = graph.revisionProposals.find(({ id }) => id === input.proposalId);
      if (proposal === undefined || proposal.projectId !== input.projectId) {
        throw new ProjectSessionArtifactError('PROPOSAL_NOT_FOUND');
      }
      if (proposal.status === 'stale') throw new ProjectSessionArtifactError('STALE_PROPOSAL');
      const completed = completedProposalDecision(graph, proposal, input.action, 'already-applied');
      if (completed !== undefined) return completed;
      if (input.action === 'accept' && !['proposed', 'ready'].includes(proposal.status)) {
        throw new ProjectSessionArtifactError('PROPOSAL_NOT_ACCEPTABLE');
      }
      if (
        input.action === 'reject' &&
        !['proposed', 'ready', 'blocked'].includes(proposal.status)
      ) {
        throw new ProjectSessionArtifactError('PROPOSAL_NOT_ACCEPTABLE');
      }
      const candidate = TimestampSchema.parse(now());
      const decidedAt = candidate < proposal.updatedAt ? proposal.updatedAt : candidate;
      const decisionId = createDecisionId();
      const write =
        input.action === 'accept'
          ? store.acceptRevisionProposal({
              decidedAt,
              decisionId,
              proposalId: proposal.id,
              resultVersionId: nextVersionId(),
            })
          : store.rejectRevisionProposal({
              decidedAt,
              decisionId,
              proposalId: proposal.id,
              reason: input.reason ?? null,
            });
      pendingSaves.add(write);
      try {
        await write;
      } catch (error) {
        if (error instanceof ProjectStoreError) {
          if (error.code === 'reconciliation-required') {
            throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
          }
          if (error.code === 'store-recovery-required') {
            throw new ProjectSessionArtifactError('RECOVERY_REQUIRED');
          }
          if (error.code === 'write-conflict') {
            const latestGraph = store.readGraph();
            const latestProposal = latestGraph.revisionProposals.find(
              ({ id }) => id === input.proposalId,
            );
            if (latestProposal !== undefined) {
              const existing = completedProposalDecision(
                latestGraph,
                latestProposal,
                input.action,
                'already-applied',
              );
              if (existing !== undefined) return existing;
            }
            throw new ProjectSessionArtifactError('PROPOSAL_NOT_ACCEPTABLE');
          }
        }
        throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      } finally {
        pendingSaves.delete(write);
      }
      const decided = store.readGraph().revisionProposals.find(({ id }) => id === proposal.id);
      if (decided?.status !== (input.action === 'accept' ? 'accepted' : 'rejected')) {
        throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      }
      if (input.action === 'reject') {
        return {
          action: 'reject',
          outcome: 'applied',
          proposalId: decided.id,
          proposalStatus: 'rejected',
        };
      }
      const acceptedVersion = store.artifacts.get(decided.targetArtifactId)?.currentVersionId;
      if (acceptedVersion === undefined) throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      return {
        action: 'accept',
        artifactId: decided.targetArtifactId,
        outcome: 'applied',
        proposalId: decided.id,
        proposalStatus: 'accepted',
        versionId: acceptedVersion,
      };
    },
    hasPendingSave() {
      return pendingSaves.size > 0;
    },
    listProjectArtifacts() {
      return active === undefined
        ? ProjectArtifactInventoryStateSchema.parse({ status: 'no-project' })
        : listProjectArtifacts(active);
    },
    listArtifactVersions(input) {
      if (active === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      return listArtifactVersions(active, input);
    },
    async recordAgentExchange(projectId, command) {
      const store = active;
      if (store === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      if (store.projects.get().id !== projectId) {
        throw new ProjectSessionArtifactError('STALE_PROJECT');
      }
      const write = store.recordAgentExchange(command);
      pendingSaves.add(write);
      try {
        await write;
      } finally {
        pendingSaves.delete(write);
      }
    },
    readArtifact(input) {
      if (active === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      return readArtifact(active, input);
    },
    async saveArtifact(input) {
      const store = active;
      if (store === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      const project = store.projects.get();
      if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
      if (store.reconciliation.status === 'needs-review') {
        throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
      }
      const artifact = store.artifacts.get(input.artifactId);
      if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
        throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
      }
      if (store.artifactFiles.get(artifact.id)?.status !== 'present') {
        throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
      }
      if (artifact.currentVersionId !== input.baseVersionId) {
        throw new ProjectSessionArtifactError('STALE_VERSION');
      }
      const currentVersion = store.artifacts.getVersion(input.baseVersionId);
      if (currentVersion === undefined || currentVersion.artifactId !== artifact.id) {
        throw new ProjectSessionArtifactError('STALE_VERSION');
      }
      if (currentVersion.content === input.content) {
        return {
          artifactId: artifact.id,
          projectId: project.id,
          savedAt: currentVersion.createdAt,
          status: 'unchanged',
          versionId: currentVersion.id,
        };
      }

      const candidateTimestamp = TimestampSchema.parse(now());
      const savedAt =
        candidateTimestamp < artifact.updatedAt ? artifact.updatedAt : candidateTimestamp;
      const versionId = nextVersionId();
      const version = ArtifactVersionSchema.parse({
        ...currentVersion,
        content: input.content,
        contentHash: hashContent(input.content),
        createdAt: savedAt,
        id: versionId,
        ordinal: currentVersion.ordinal + 1,
        origin: { type: 'writer-edit' },
        parentVersionId: currentVersion.id,
      });
      const nextArtifact = ArtifactSchema.parse({
        ...artifact,
        currentVersionId: version.id,
        updatedAt: savedAt,
      });
      const commit = store.commitArtifactVersion({ artifact: nextArtifact, version });
      pendingSaves.add(commit);
      try {
        await commit;
      } catch (error) {
        if (error instanceof ProjectStoreError) {
          if (error.code === 'reconciliation-required') {
            throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
          }
          if (error.code === 'write-conflict') {
            throw new ProjectSessionArtifactError('SAVE_CONFLICT');
          }
          if (error.code === 'store-recovery-required') {
            throw new ProjectSessionArtifactError('RECOVERY_REQUIRED');
          }
        }
        throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      } finally {
        pendingSaves.delete(commit);
      }
      return {
        artifactId: nextArtifact.id,
        projectId: project.id,
        savedAt,
        status: 'saved',
        versionId: version.id,
      };
    },
    async restoreArtifactVersion(input) {
      const store = active;
      if (store === undefined) throw new ProjectSessionArtifactError('NO_ACTIVE_PROJECT');
      const project = store.projects.get();
      if (project.id !== input.projectId) throw new ProjectSessionArtifactError('STALE_PROJECT');
      if (store.reconciliation.status === 'needs-review') {
        throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
      }
      const artifact = store.artifacts.get(input.artifactId);
      if (artifact === undefined || artifact.lifecycleStatus !== 'active') {
        throw new ProjectSessionArtifactError('ARTIFACT_UNAVAILABLE');
      }
      if (artifact.currentVersionId !== input.expectedCurrentVersionId) {
        throw new ProjectSessionArtifactError('STALE_VERSION');
      }
      const source = store.artifacts.getVersion(input.sourceVersionId);
      if (source === undefined || source.artifactId !== artifact.id) {
        throw new ProjectSessionArtifactError('SOURCE_VERSION_UNAVAILABLE');
      }
      if (source.id === artifact.currentVersionId) {
        throw new ProjectSessionArtifactError('SOURCE_IS_CURRENT');
      }
      const currentVersion = store.artifacts.getVersion(artifact.currentVersionId);
      if (currentVersion === undefined) throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      const candidate = TimestampSchema.parse(now());
      const restoredAt = candidate < artifact.updatedAt ? artifact.updatedAt : candidate;
      const versionId = nextVersionId();
      const write = store.restoreArtifactVersion({
        artifactId: artifact.id,
        decisionId: createDecisionId(),
        expectedCurrentVersionId: artifact.currentVersionId,
        restoredAt,
        resultVersionId: versionId,
        sourceVersionId: source.id,
      });
      pendingSaves.add(write);
      try {
        await write;
      } catch (error) {
        if (error instanceof ProjectStoreError) {
          if (error.code === 'store-recovery-required') {
            throw new ProjectSessionArtifactError('RECOVERY_REQUIRED');
          }
          if (error.code === 'reconciliation-required') {
            throw new ProjectSessionArtifactError('PROJECT_NEEDS_REVIEW');
          }
          if (error.code === 'write-conflict') {
            if (
              store.artifacts.get(input.artifactId)?.currentVersionId !==
              input.expectedCurrentVersionId
            ) {
              throw new ProjectSessionArtifactError('STALE_VERSION');
            }
            throw new ProjectSessionArtifactError('SAVE_CONFLICT');
          }
        }
        throw new ProjectSessionArtifactError('INTERNAL_ERROR');
      } finally {
        pendingSaves.delete(write);
      }
      return {
        artifactId: artifact.id,
        ordinal: currentVersion.ordinal + 1,
        projectId: project.id,
        restoredAt,
        sourceVersionId: source.id,
        status: 'restored',
        versionId,
      };
    },
    async waitForPendingSaves() {
      await Promise.all([...pendingSaves]);
    },
  };
}
