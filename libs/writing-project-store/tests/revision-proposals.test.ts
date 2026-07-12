import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  AgentRunSchema,
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_TYPES,
  ConversationSchema,
  MessageSchema,
  ProjectSchema,
  RevisionProposalSchema,
  TimestampSchema,
  computeProposalFingerprint,
  createAgentRunId,
  createArtifactId,
  createArtifactVersionId,
  createConversationId,
  createDecisionId,
  createMessageId,
  createProjectId,
  createRevisionHunkId,
  createRevisionProposalId,
  hashContent,
  validateWritingProjectGraph,
  type Artifact,
  type ArtifactVersion,
  type Project,
  type RevisionProposal,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  createWritingProjectStore,
  openWritingProjectStore,
  type RecordAgentExchangeCommand,
} from '../src/index.js';
import { createProjectStoreRuntime, nodeProjectStoreDependencies } from '../src/testing.js';

const directories: string[] = [];
const CREATED_AT = TimestampSchema.parse('2026-07-12T12:00:00.000Z');
const ARTIFACT_AT = TimestampSchema.parse('2026-07-12T12:01:00.000Z');
const COMPLETED_AT = TimestampSchema.parse('2026-07-12T12:02:00.000Z');
const REVISED_AT = TimestampSchema.parse('2026-07-12T12:03:00.000Z');

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-proposal-'));
  directories.push(directory);
  return directory;
}

function project(): Project {
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Proposal novel',
    description: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  });
}

function artifactRecords(value: Project): { artifact: Artifact; version: ArtifactVersion } {
  const artifactId = createArtifactId();
  const version = ArtifactVersionSchema.parse({
    schemaVersion: 1,
    kind: 'artifact-version',
    id: createArtifactVersionId(),
    projectId: value.id,
    artifactId,
    ordinal: 1,
    parentVersionId: null,
    content: 'Quiet harbor.',
    contentHash: hashContent('Quiet harbor.'),
    origin: { type: 'writer-edit' },
    createdAt: ARTIFACT_AT,
  });
  return {
    artifact: ArtifactSchema.parse({
      schemaVersion: 1,
      kind: 'artifact',
      id: artifactId,
      projectId: value.id,
      artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
      title: 'Chapter one',
      relativePath: 'chapters/one.md',
      canonicalStatus: 'canonical',
      lifecycleStatus: 'active',
      currentVersionId: version.id,
      createdAt: ARTIFACT_AT,
      updatedAt: ARTIFACT_AT,
    }),
    version,
  };
}

function proposalExchange(
  value: Project,
  artifact: Artifact,
  version: ArtifactVersion,
): RecordAgentExchangeCommand & { revisionProposal: RevisionProposal } {
  const conversationId = createConversationId();
  const instructionMessageId = createMessageId();
  const runId = createAgentRunId();
  const workflow = { key: 'change', version: '1' } as const;
  const model = { provider: 'openai', model: 'gpt-5.4-mini' } as const;
  const instruction = 'Make the opening more tense.';
  const provenance = { runId, instructionMessageId, sources: [], model, workflow };
  const conversation = ConversationSchema.parse({
    schemaVersion: 1,
    kind: 'conversation',
    id: conversationId,
    projectId: value.id,
    title: 'Opening revision',
    status: 'active',
    createdAt: CREATED_AT,
    updatedAt: COMPLETED_AT,
  });
  const instructionMessage = MessageSchema.parse({
    schemaVersion: 1,
    kind: 'message',
    id: instructionMessageId,
    projectId: value.id,
    conversationId,
    role: 'writer',
    content: instruction,
    citations: [],
    provenance: null,
    createdAt: CREATED_AT,
  });
  const run = AgentRunSchema.parse({
    schemaVersion: 1,
    kind: 'agent-run',
    id: runId,
    projectId: value.id,
    conversationId,
    instructionMessageId,
    workflow,
    model,
    sourceManifest: [],
    status: 'succeeded',
    error: null,
    createdAt: CREATED_AT,
    updatedAt: COMPLETED_AT,
    startedAt: CREATED_AT,
    completedAt: COMPLETED_AT,
  });
  const assistantMessage = MessageSchema.parse({
    schemaVersion: 1,
    kind: 'message',
    id: createMessageId(),
    projectId: value.id,
    conversationId,
    role: 'assistant',
    content: 'A bounded revision proposal is ready.',
    citations: [],
    provenance,
    createdAt: COMPLETED_AT,
  });
  const proposalId = createRevisionProposalId();
  const originalText = version.content.slice(0, 5);
  const proposalWithoutFingerprint = {
    schemaVersion: 1,
    kind: 'revision-proposal',
    id: proposalId,
    projectId: value.id,
    targetArtifactId: artifact.id,
    baseVersionId: version.id,
    targetRange: { unit: 'utf16-code-unit', start: 0, end: 5 },
    hunks: [
      {
        schemaVersion: 1,
        kind: 'revision-hunk',
        id: createRevisionHunkId(),
        projectId: value.id,
        proposalId,
        targetArtifactId: artifact.id,
        baseVersionId: version.id,
        ordinal: 0,
        range: { unit: 'utf16-code-unit', start: 0, end: 5 },
        originalText,
        originalTextHash: hashContent(originalText),
        replacementMarkdown: 'Uneasy',
        createdAt: COMPLETED_AT,
      },
    ],
    instruction,
    rationale: 'A more unsettled opening raises tension without widening the edit.',
    protectedConstraints: [],
    citations: [],
    provenance,
    revisionAttempt: 0,
    previousProposalId: null,
    status: 'proposed',
    evaluationId: null,
    decisionId: null,
    supersededByProposalId: null,
    createdAt: COMPLETED_AT,
    updatedAt: COMPLETED_AT,
  };
  const revisionProposal = RevisionProposalSchema.parse({
    ...proposalWithoutFingerprint,
    fingerprint: computeProposalFingerprint(
      proposalWithoutFingerprint as Parameters<typeof computeProposalFingerprint>[0],
    ),
  });
  return { conversation, instructionMessage, run, assistantMessage, revisionProposal };
}

afterEach(() => {
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('revision proposal persistence', () => {
  it('accepts one current unevaluated proposal and persists its complete decision graph', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const exchange = proposalExchange(value, artifact, version);
    await store.recordAgentExchange(exchange);
    const resultVersionId = createArtifactVersionId();

    await store.acceptRevisionProposal({
      proposalId: exchange.revisionProposal.id,
      decisionId: createDecisionId(),
      resultVersionId,
      decidedAt: REVISED_AT,
    });

    const graph = store.readGraph();
    expect(graph.revisionProposals).toEqual([
      expect.objectContaining({
        id: exchange.revisionProposal.id,
        status: 'accepted',
        evaluationId: null,
      }),
    ]);
    expect(graph.decisions).toEqual([
      expect.objectContaining({
        decisionType: 'accept-proposal',
        status: 'committed',
        resultVersionId,
      }),
    ]);
    expect(graph.artifactVersions).toHaveLength(2);
    expect(graph.artifacts[0]?.currentVersionId).toBe(resultVersionId);
    expect(graph.artifactVersions[1]?.content).toBe('Uneasy harbor.');
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe('Uneasy harbor.');
    expect(store.artifactSearch.search({ query: 'Uneasy' })).toEqual([
      { artifactId: artifact.id, versionId: resultVersionId },
    ]);
    expect(validateWritingProjectGraph(graph)).toEqual({ valid: true, issues: [] });
    await expect(
      store.acceptRevisionProposal({
        proposalId: exchange.revisionProposal.id,
        decisionId: createDecisionId(),
        resultVersionId: createArtifactVersionId(),
        decidedAt: REVISED_AT,
      }),
    ).rejects.toMatchObject({ code: 'write-conflict' });
    expect(store.readGraph().artifactVersions).toHaveLength(2);
    expect(store.readGraph().decisions).toHaveLength(1);
    store.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.readGraph()).toMatchObject({
      revisionProposals: [{ status: 'accepted' }],
      decisions: [{ status: 'committed', resultVersionId }],
      artifacts: [{ currentVersionId: resultVersionId }],
    });
    reopened.close();
  });

  it('rejects once without changing Markdown or artifact versions', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const exchange = proposalExchange(value, artifact, version);
    await store.recordAgentExchange(exchange);

    await store.rejectRevisionProposal({
      proposalId: exchange.revisionProposal.id,
      decisionId: createDecisionId(),
      reason: 'The new tone is too strong.',
      decidedAt: REVISED_AT,
    });

    expect(store.readGraph()).toMatchObject({
      artifacts: [{ currentVersionId: version.id }],
      artifactVersions: [{ id: version.id }],
      revisionProposals: [{ status: 'rejected' }],
      decisions: [
        {
          decisionType: 'reject-proposal',
          status: 'committed',
          reason: 'The new tone is too strong.',
          resultVersionId: null,
        },
      ],
    });
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe(version.content);
    await expect(
      store.rejectRevisionProposal({
        proposalId: exchange.revisionProposal.id,
        decisionId: createDecisionId(),
        reason: null,
        decidedAt: REVISED_AT,
      }),
    ).rejects.toMatchObject({ code: 'write-conflict' });
    store.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.readGraph().decisions).toHaveLength(1);
    expect(reopened.readGraph().artifactVersions).toHaveLength(1);
    reopened.close();
  });

  it('recovers one complete acceptance after Markdown promotion crashes', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    let crash = false;
    const runtime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      completedWritePhase(phase) {
        if (crash && phase === 'markdown-promoted') {
          crash = false;
          throw new Error('injected acceptance crash');
        }
      },
    });
    const store = runtime.create({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const exchange = proposalExchange(value, artifact, version);
    await store.recordAgentExchange(exchange);
    const resultVersionId = createArtifactVersionId();
    const decisionId = createDecisionId();
    crash = true;

    await expect(
      store.acceptRevisionProposal({
        proposalId: exchange.revisionProposal.id,
        decisionId,
        resultVersionId,
        decidedAt: REVISED_AT,
      }),
    ).rejects.toMatchObject({ code: 'store-recovery-required' });
    store.close();

    const recovered = openWritingProjectStore({ projectDirectory: directory });
    const graph = recovered.readGraph();
    expect(
      graph.artifactVersions.filter((candidate) => candidate.id === resultVersionId),
    ).toHaveLength(1);
    expect(graph.decisions).toEqual([
      expect.objectContaining({ id: decisionId, status: 'committed', resultVersionId }),
    ]);
    expect(graph.revisionProposals).toEqual([
      expect.objectContaining({ status: 'accepted', decisionId }),
    ]);
    expect(graph.artifacts[0]?.currentVersionId).toBe(resultVersionId);
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe('Uneasy harbor.');
    expect(recovered.artifactSearch.search({ query: 'Uneasy' })).toHaveLength(1);
    expect(validateWritingProjectGraph(graph)).toEqual({ valid: true, issues: [] });
    recovered.close();
  });

  it('atomically persists and reopens one proposal without changing manuscript content', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const command = proposalExchange(value, artifact, version);

    await store.recordAgentExchange(command);

    expect(store.readGraph().revisionProposals).toEqual([command.revisionProposal]);
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe(version.content);
    store.close();
    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.readGraph().revisionProposals).toEqual([command.revisionProposal]);
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe(version.content);
    reopened.close();
  });

  it('rolls back the complete exchange when the proposal base is not current', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const revisedVersion = ArtifactVersionSchema.parse({
      ...version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: version.id,
      content: 'Changed harbor.',
      contentHash: hashContent('Changed harbor.'),
      createdAt: REVISED_AT,
    });
    const revisedArtifact = ArtifactSchema.parse({
      ...artifact,
      currentVersionId: revisedVersion.id,
      updatedAt: REVISED_AT,
    });
    await store.commitArtifactVersion({ artifact: revisedArtifact, version: revisedVersion });

    await expect(
      store.recordAgentExchange(proposalExchange(value, artifact, version)),
    ).rejects.toMatchObject({ code: 'write-conflict' });
    expect(store.readGraph()).toMatchObject({
      conversations: [],
      messages: [],
      agentRuns: [],
      revisionProposals: [],
    });
    store.close();
  });

  it('durably marks a proposal stale in the artifact-version finalization transaction', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const command = proposalExchange(value, artifact, version);
    await store.recordAgentExchange(command);
    const revisedVersion = ArtifactVersionSchema.parse({
      ...version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: version.id,
      content: 'Changed harbor.',
      contentHash: hashContent('Changed harbor.'),
      createdAt: REVISED_AT,
    });
    const revisedArtifact = ArtifactSchema.parse({
      ...artifact,
      currentVersionId: revisedVersion.id,
      updatedAt: REVISED_AT,
    });

    await store.commitArtifactVersion({ artifact: revisedArtifact, version: revisedVersion });

    expect(store.readGraph().revisionProposals).toEqual([
      expect.objectContaining({ id: command.revisionProposal.id, status: 'stale' }),
    ]);
    await expect(
      store.acceptRevisionProposal({
        proposalId: command.revisionProposal.id,
        decisionId: createDecisionId(),
        resultVersionId: createArtifactVersionId(),
        decidedAt: REVISED_AT,
      }),
    ).rejects.toMatchObject({ code: 'write-conflict' });
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe(
      revisedVersion.content,
    );
    store.close();
    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.readGraph().revisionProposals[0]?.status).toBe('stale');
    reopened.close();
  });

  it('marks a current proposal stale when an earlier version is restored', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const revisedVersion = ArtifactVersionSchema.parse({
      ...version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: version.id,
      content: 'Changed harbor.',
      contentHash: hashContent('Changed harbor.'),
      createdAt: REVISED_AT,
    });
    const revisedArtifact = ArtifactSchema.parse({
      ...artifact,
      currentVersionId: revisedVersion.id,
      updatedAt: REVISED_AT,
    });
    await store.commitArtifactVersion({ artifact: revisedArtifact, version: revisedVersion });
    const proposal = proposalExchange(value, revisedArtifact, revisedVersion);
    await store.recordAgentExchange(proposal);
    const restoredAt = TimestampSchema.parse('2026-07-12T12:04:00.000Z');

    await store.restoreArtifactVersion({
      artifactId: artifact.id,
      sourceVersionId: version.id,
      expectedCurrentVersionId: revisedVersion.id,
      decisionId: createDecisionId(),
      resultVersionId: createArtifactVersionId(),
      restoredAt,
    });

    expect(store.readGraph().revisionProposals).toEqual([
      expect.objectContaining({ id: proposal.revisionProposal.id, status: 'stale' }),
    ]);
    store.close();
  });

  it('marks a proposal stale when open reconciles a safe external edit', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const { artifact, version } = artifactRecords(value);
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const command = proposalExchange(value, artifact, version);
    await store.recordAgentExchange(command);
    store.close();

    writeFileSync(join(directory, artifact.relativePath), 'Externally changed harbor.', 'utf8');
    const reconciled = openWritingProjectStore({ projectDirectory: directory });

    expect(reconciled.reconciliation.status).toBe('reconciled');
    expect(reconciled.readGraph().revisionProposals[0]?.status).toBe('stale');
    expect(reconciled.readGraph().artifacts[0]?.currentVersionId).not.toBe(version.id);
    reconciled.close();
  });

  it('marks a proposal stale when recovery finalizes a promoted artifact version', async () => {
    const directory = temporaryDirectory();
    const value = project();
    let crashAfterPromotion = false;
    const runtime = createProjectStoreRuntime({
      ...nodeProjectStoreDependencies,
      completedWritePhase(phase) {
        if (crashAfterPromotion && phase === 'intent-promoted') {
          crashAfterPromotion = false;
          throw new Error('injected crash');
        }
      },
    });
    const { artifact, version } = artifactRecords(value);
    const store = runtime.create({ projectDirectory: directory, project: value });
    await store.createArtifact({ artifact, initialVersion: version });
    const command = proposalExchange(value, artifact, version);
    await store.recordAgentExchange(command);
    const revisedVersion = ArtifactVersionSchema.parse({
      ...version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: version.id,
      content: 'Recovered harbor.',
      contentHash: hashContent('Recovered harbor.'),
      createdAt: REVISED_AT,
    });
    const revisedArtifact = ArtifactSchema.parse({
      ...artifact,
      currentVersionId: revisedVersion.id,
      updatedAt: REVISED_AT,
    });
    crashAfterPromotion = true;

    await expect(
      store.commitArtifactVersion({ artifact: revisedArtifact, version: revisedVersion }),
    ).rejects.toMatchObject({ code: 'store-recovery-required' });
    store.close();

    const recovered = openWritingProjectStore({ projectDirectory: directory });
    expect(recovered.readGraph().revisionProposals[0]?.status).toBe('stale');
    expect(recovered.readGraph().artifacts[0]?.currentVersionId).toBe(revisedVersion.id);
    expect(readFileSync(join(directory, artifact.relativePath), 'utf8')).toBe(
      revisedVersion.content,
    );
    recovered.close();
    const repeated = openWritingProjectStore({ projectDirectory: directory });
    expect(repeated.readGraph().revisionProposals[0]?.status).toBe('stale');
    repeated.close();
  });
});
