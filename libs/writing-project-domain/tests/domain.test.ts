import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  AgentRunSchema,
  ArtifactRelationSchema,
  ArtifactSchema,
  ArtifactVersionSchema,
  BUILTIN_ARTIFACT_RELATION_KINDS,
  BUILTIN_ARTIFACT_TYPES,
  CURRENT_SCHEMA_VERSION,
  ContentHashSchema,
  ConversationSchema,
  DecisionSchema,
  EvaluationSchema,
  InvalidProposalEvaluationError,
  InvalidStateTransitionError,
  MessageSchema,
  ProjectMemorySchema,
  ProjectSchema,
  ProposalAcceptanceError,
  RevisionHunkSchema,
  RevisionProposalSchema,
  TimestampSchema,
  ToolActivitySchema,
  UnsupportedSchemaVersionError,
  WritingProjectRecordSchema,
  acceptRevisionProposal,
  applyRevisionProposal,
  checkProposalAcceptability,
  checkProposalBase,
  computeProposalFingerprint,
  completeRevisionProposalEvaluation,
  createAgentRunId,
  createArtifactId,
  createArtifactRelationId,
  createArtifactVersionId,
  createConversationId,
  createDecisionId,
  createEvaluationId,
  createMessageId,
  createProjectId,
  createProjectMemoryId,
  createRevisionHunkId,
  createRevisionProposalId,
  createToolActivityId,
  parseWritingProjectRecord,
  rejectRevisionProposal,
  transitionAgentRun,
  transitionDecision,
  transitionEvaluation,
  transitionRevisionProposal,
  validateWritingProjectGraph,
} from '../src/index.js';

const NOW = TimestampSchema.parse('2026-07-11T10:00:00.000Z');
const LATER = TimestampSchema.parse('2026-07-11T10:05:00.000Z');

function hash(content: string) {
  return ContentHashSchema.parse(
    'sha256:' + createHash('sha256').update(content, 'utf8').digest('hex'),
  );
}

function createFixture() {
  const projectId = createProjectId();
  const artifactId = createArtifactId();
  const supportingArtifactId = createArtifactId();
  const versionId = createArtifactVersionId();
  const supportingVersionId = createArtifactVersionId();
  const conversationId = createConversationId();
  const instructionMessageId = createMessageId();
  const runId = createAgentRunId();
  const proposalId = createRevisionProposalId();
  const hunkId = createRevisionHunkId();
  const evaluationId = createEvaluationId();
  const content = 'The lamp flickered.';

  const project = ProjectSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'project',
    id: projectId,
    name: 'Harbor novel',
    description: null,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const version = ArtifactVersionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact-version',
    id: versionId,
    projectId,
    artifactId,
    ordinal: 1,
    parentVersionId: null,
    content,
    contentHash: hash(content),
    origin: {
      type: 'import',
      sourcePath: '/source/chapter-12.md',
      sourceContentHash: hash(content),
    },
    createdAt: NOW,
  });

  const supportingVersion = ArtifactVersionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact-version',
    id: supportingVersionId,
    projectId,
    artifactId: supportingArtifactId,
    ordinal: 1,
    parentVersionId: null,
    content: 'Keep the narrator restrained.',
    contentHash: hash('Keep the narrator restrained.'),
    origin: {
      type: 'import',
      sourcePath: '/source/voice.md',
      sourceContentHash: hash('Keep the narrator restrained.'),
    },
    createdAt: NOW,
  });

  const artifact = ArtifactSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact',
    id: artifactId,
    projectId,
    artifactType: BUILTIN_ARTIFACT_TYPES.manuscript,
    title: 'Chapter 12',
    relativePath: 'manuscript/chapter-12.md',
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: versionId,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const supportingArtifact = ArtifactSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact',
    id: supportingArtifactId,
    projectId,
    artifactType: BUILTIN_ARTIFACT_TYPES.voiceGuide,
    title: 'Voice guide',
    relativePath: 'guidance/voice.md',
    canonicalStatus: 'canonical',
    lifecycleStatus: 'active',
    currentVersionId: supportingVersionId,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const relation = ArtifactRelationSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'artifact-relation',
    id: createArtifactRelationId(),
    projectId,
    fromArtifactId: supportingArtifactId,
    toArtifactId: artifactId,
    relation: BUILTIN_ARTIFACT_RELATION_KINDS.constrains,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const conversation = ConversationSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'conversation',
    id: conversationId,
    projectId,
    title: 'Chapter 12 revision',
    status: 'active',
    createdAt: NOW,
    updatedAt: NOW,
  });

  const message = MessageSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'message',
    id: instructionMessageId,
    projectId,
    conversationId,
    role: 'writer',
    content: 'Make this scene more tense and preserve the revelation.',
    citations: [],
    provenance: null,
    createdAt: NOW,
  });

  const sourceManifest = [
    {
      source: {
        artifactId,
        versionId,
        range: { unit: 'utf16-code-unit', start: 0, end: content.length },
      },
      category: 'selected-text' as const,
      contentHash: version.contentHash,
    },
  ];

  const model = { provider: 'openai', model: 'gpt-5' };
  const workflow = { key: 'change', version: '1' };

  const run = AgentRunSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'agent-run',
    id: runId,
    projectId,
    conversationId,
    instructionMessageId,
    workflow,
    model,
    sourceManifest,
    status: 'succeeded',
    error: null,
    createdAt: NOW,
    updatedAt: LATER,
    startedAt: NOW,
    completedAt: LATER,
  });

  const provenance = {
    runId,
    instructionMessageId,
    sources: sourceManifest,
    model,
    workflow,
  };

  const hunk = RevisionHunkSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'revision-hunk',
    id: hunkId,
    projectId,
    proposalId,
    targetArtifactId: artifactId,
    baseVersionId: versionId,
    ordinal: 0,
    range: { unit: 'utf16-code-unit', start: 0, end: content.length },
    originalText: content,
    originalTextHash: hash(content),
    replacementMarkdown: 'The lamp guttered, then steadied.',
    createdAt: NOW,
  });

  const proposalWithoutFingerprint = RevisionProposalSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'revision-proposal',
    id: proposalId,
    projectId,
    targetArtifactId: artifactId,
    baseVersionId: versionId,
    targetRange: { unit: 'utf16-code-unit', start: 0, end: content.length },
    hunks: [hunk],
    instruction: message.content,
    rationale: 'Increase tension without changing the revelation.',
    protectedConstraints: [{ statement: 'Preserve the revelation.', source: null }],
    citations: [
      {
        artifact: {
          artifactId,
          versionId,
          range: { unit: 'utf16-code-unit', start: 0, end: content.length },
        },
        artifactTitle: artifact.title,
        excerpt: content,
        locationLabel: null,
        reason: 'This is the selected revision target.',
      },
    ],
    provenance,
    fingerprint: hash('pending-fingerprint'),
    revisionAttempt: 0,
    previousProposalId: null,
    status: 'ready',
    evaluationId,
    decisionId: null,
    supersededByProposalId: null,
    createdAt: NOW,
    updatedAt: LATER,
  });
  const proposal = RevisionProposalSchema.parse({
    ...proposalWithoutFingerprint,
    fingerprint: computeProposalFingerprint(proposalWithoutFingerprint),
  });
  const fingerprint = proposal.fingerprint;

  const evaluation = EvaluationSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'evaluation',
    id: evaluationId,
    projectId,
    proposalId,
    runId,
    rubric: { key: 'revision-quality', version: '1' },
    proposalFingerprint: fingerprint,
    status: 'passed',
    protectedConstraintStatus: 'passed',
    findings: [
      {
        criterion: 'protected-revelation',
        outcome: 'passed',
        rationale: 'The revelation remains unchanged.',
        citations: proposal.citations,
      },
    ],
    provenance,
    error: null,
    createdAt: NOW,
    updatedAt: LATER,
    startedAt: NOW,
    completedAt: LATER,
  });

  const toolActivity = ToolActivitySchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'tool-activity',
    id: createToolActivityId(),
    projectId,
    runId,
    sequence: 0,
    tool: 'create-revision-proposal',
    input: { artifactId },
    output: { proposalId },
    status: 'succeeded',
    error: null,
    createdAt: NOW,
    updatedAt: LATER,
    startedAt: NOW,
    completedAt: LATER,
  });

  const memory = ProjectMemorySchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'project-memory',
    id: createProjectMemoryId(),
    projectId,
    statement: 'Keep high-tension narration restrained.',
    scope: { type: 'project' },
    source: { type: 'writer-entry' },
    origin: 'explicit',
    confidence: 1,
    status: 'active',
    confirmationDecisionId: null,
    createdAt: NOW,
    updatedAt: NOW,
  });

  const decision = DecisionSchema.parse({
    schemaVersion: CURRENT_SCHEMA_VERSION,
    kind: 'decision',
    id: createDecisionId(),
    projectId,
    decisionType: 'accept-proposal',
    target: { type: 'proposal', proposalId },
    status: 'pending',
    actor: { type: 'writer' },
    reason: null,
    resultVersionId: null,
    createdAt: NOW,
    updatedAt: NOW,
  });

  return {
    project,
    artifact,
    supportingArtifact,
    relation,
    version,
    supportingVersion,
    conversation,
    message,
    run,
    toolActivity,
    proposal,
    hunk,
    evaluation,
    memory,
    decision,
  };
}

describe('durable schemas', () => {
  it('round-trips every required durable record through JSON', () => {
    const fixture = createFixture();
    const records = [
      fixture.project,
      fixture.artifact,
      fixture.supportingArtifact,
      fixture.relation,
      fixture.version,
      fixture.supportingVersion,
      fixture.conversation,
      fixture.message,
      fixture.run,
      fixture.toolActivity,
      fixture.proposal,
      fixture.decision,
      fixture.evaluation,
      fixture.memory,
    ];

    for (const record of records) {
      const parsed = WritingProjectRecordSchema.parse(record);
      expect(WritingProjectRecordSchema.parse(JSON.parse(JSON.stringify(parsed)))).toEqual(parsed);
    }

    expect(RevisionHunkSchema.parse(JSON.parse(JSON.stringify(fixture.hunk)))).toEqual(
      fixture.hunk,
    );
  });

  it('preserves additive root fields and rejects unsupported schema versions', () => {
    const project = createFixture().project;
    const parsed = ProjectSchema.parse({ ...project, futureMetadata: 'preserved' });
    expect(parsed).toHaveProperty('futureMetadata', 'preserved');

    expect(() => parseWritingProjectRecord({ ...project, schemaVersion: 2 })).toThrow(
      UnsupportedSchemaVersionError,
    );
  });

  it('requires normalized and monotonic lifecycle timestamps', () => {
    const { run } = createFixture();
    expect(TimestampSchema.safeParse('2026-07-11T03:00:00-07:00').success).toBe(false);
    expect(() =>
      AgentRunSchema.parse({
        ...run,
        startedAt: '2026-07-11T09:59:00.000Z',
      }),
    ).toThrow();
  });

  it('requires evaluation run identity to match its provenance', () => {
    const { evaluation } = createFixture();
    expect(() =>
      EvaluationSchema.parse({
        ...evaluation,
        provenance: { ...evaluation.provenance, runId: createAgentRunId() },
      }),
    ).toThrow();
  });

  it('enforces proposal hunk and memory activation invariants', () => {
    const { proposal, hunk, project } = createFixture();
    expect(() =>
      RevisionProposalSchema.parse({
        ...proposal,
        hunks: [
          hunk,
          {
            ...hunk,
            id: createRevisionHunkId(),
            ordinal: 1,
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      ProjectMemorySchema.parse({
        schemaVersion: CURRENT_SCHEMA_VERSION,
        kind: 'project-memory',
        id: createProjectMemoryId(),
        projectId: project.id,
        statement: 'Prefer restrained narration.',
        scope: { type: 'project' },
        source: { type: 'writer-entry' },
        origin: 'inferred',
        confidence: 0.7,
        status: 'active',
        confirmationDecisionId: null,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    ).toThrow();
  });
});

describe('state transitions', () => {
  it('supports valid run transitions and rejects invalid terminal transitions', () => {
    const fixture = createFixture();
    const queued = AgentRunSchema.parse({
      ...fixture.run,
      status: 'queued',
      error: null,
      updatedAt: NOW,
      startedAt: null,
      completedAt: null,
    });

    const running = transitionAgentRun(queued, 'running', NOW);
    const succeeded = transitionAgentRun(running, 'succeeded', LATER);

    expect(succeeded.status).toBe('succeeded');
    expect(() => transitionAgentRun(succeeded, 'failed', LATER)).toThrow(
      InvalidStateTransitionError,
    );
  });

  it('supports proposal, decision, and evaluation transitions', () => {
    const fixture = createFixture();
    const proposed = RevisionProposalSchema.parse({
      ...fixture.proposal,
      status: 'proposed',
      evaluationId: null,
    });
    expect(() => transitionRevisionProposal(proposed, 'ready', LATER)).toThrow(
      InvalidStateTransitionError,
    );
    const ready = completeRevisionProposalEvaluation(proposed, fixture.evaluation, 'ready', LATER);

    expect(() =>
      transitionRevisionProposal(ready, 'accepted', LATER, {
        decisionId: fixture.decision.id,
      }),
    ).toThrow(InvalidStateTransitionError);

    const accepted = acceptRevisionProposal(
      ready,
      fixture.artifact,
      [fixture.version],
      fixture.evaluation,
      fixture.decision,
      LATER,
    );
    expect(accepted.status).toBe('accepted');
    expect(() =>
      transitionRevisionProposal(accepted, 'rejected', LATER, {
        decisionId: fixture.decision.id,
      }),
    ).toThrow(InvalidStateTransitionError);

    const committed = transitionDecision(fixture.decision, 'committed', LATER, {
      resultVersionId: createArtifactVersionId(),
    });
    expect(committed.status).toBe('committed');
    expect(() => transitionDecision(committed, 'aborted', LATER)).toThrow(
      InvalidStateTransitionError,
    );

    const pendingEvaluation = EvaluationSchema.parse({
      ...fixture.evaluation,
      status: 'pending',
      protectedConstraintStatus: 'pending',
      findings: [],
      startedAt: null,
      completedAt: null,
      updatedAt: NOW,
    });
    const evaluating = transitionEvaluation(pendingEvaluation, 'running', NOW);
    const passed = transitionEvaluation(evaluating, 'passed', LATER, {
      protectedConstraintStatus: 'passed',
    });
    expect(passed.status).toBe('passed');
    expect(() => transitionEvaluation(passed, 'failed', LATER)).toThrow(
      InvalidStateTransitionError,
    );
  });

  it('covers failure, cancellation, blocked, stale, superseded, and abort paths', () => {
    const fixture = createFixture();
    const queuedRun = AgentRunSchema.parse({
      ...fixture.run,
      status: 'queued',
      error: null,
      updatedAt: NOW,
      startedAt: null,
      completedAt: null,
    });
    const runningRun = transitionAgentRun(queuedRun, 'running', NOW);
    const failedRun = transitionAgentRun(runningRun, 'failed', LATER, {
      error: { code: 'provider-timeout', message: 'Provider timed out.', retryable: true },
    });
    expect(failedRun.status).toBe('failed');
    expect(transitionAgentRun(queuedRun, 'cancelled', NOW).status).toBe('cancelled');
    expect(() => transitionAgentRun(queuedRun, 'failed', LATER)).toThrow(
      InvalidStateTransitionError,
    );

    const proposed = RevisionProposalSchema.parse({
      ...fixture.proposal,
      status: 'proposed',
      evaluationId: null,
    });
    const failedEvaluation = EvaluationSchema.parse({
      ...fixture.evaluation,
      status: 'failed',
      protectedConstraintStatus: 'failed',
    });
    expect(() =>
      completeRevisionProposalEvaluation(proposed, failedEvaluation, 'ready', LATER),
    ).toThrow(InvalidProposalEvaluationError);
    const blocked = completeRevisionProposalEvaluation(
      proposed,
      failedEvaluation,
      'blocked',
      LATER,
    );
    expect(transitionRevisionProposal(blocked, 'stale', LATER).status).toBe('stale');

    const replacementId = createRevisionProposalId();
    const superseded = transitionRevisionProposal(proposed, 'superseded', LATER, {
      supersededByProposalId: replacementId,
    });
    expect(superseded.supersededByProposalId).toBe(replacementId);
    expect(() => transitionRevisionProposal(superseded, 'ready', LATER)).toThrow(
      InvalidStateTransitionError,
    );

    expect(transitionDecision(fixture.decision, 'aborted', LATER).status).toBe('aborted');

    const pendingEvaluation = EvaluationSchema.parse({
      ...fixture.evaluation,
      status: 'pending',
      protectedConstraintStatus: 'pending',
      findings: [],
      error: null,
      startedAt: null,
      completedAt: null,
      updatedAt: NOW,
    });
    expect(transitionEvaluation(pendingEvaluation, 'cancelled', LATER).status).toBe('cancelled');
    const runningEvaluation = transitionEvaluation(pendingEvaluation, 'running', NOW);
    expect(
      transitionEvaluation(runningEvaluation, 'errored', LATER, {
        error: {
          code: 'evaluation-failed',
          message: 'Evaluation failed safely.',
          retryable: true,
        },
      }).status,
    ).toBe('errored');
    expect(() =>
      transitionEvaluation(pendingEvaluation, 'passed', LATER, {
        protectedConstraintStatus: 'passed',
      }),
    ).toThrow(InvalidStateTransitionError);
  });
});

describe('proposal safety', () => {
  it('deterministically applies ordered proposal hunks to the immutable base', () => {
    const fixture = createFixture();
    expect(applyRevisionProposal(fixture.proposal, fixture.version)).toBe(
      fixture.hunk.replacementMarkdown,
    );
  });

  it('distinguishes current, stale, wrong-artifact, and missing-version bases', () => {
    const fixture = createFixture();
    expect(checkProposalBase(fixture.proposal, fixture.artifact, [fixture.version])).toMatchObject({
      kind: 'current',
    });

    const newerVersion = ArtifactVersionSchema.parse({
      ...fixture.version,
      id: createArtifactVersionId(),
      ordinal: 2,
      parentVersionId: fixture.version.id,
      origin: { type: 'writer-edit' },
      createdAt: LATER,
    });
    const changedArtifact = ArtifactSchema.parse({
      ...fixture.artifact,
      currentVersionId: newerVersion.id,
      updatedAt: LATER,
    });
    expect(
      checkProposalBase(fixture.proposal, changedArtifact, [fixture.version, newerVersion]),
    ).toMatchObject({ kind: 'stale' });
    expect(() =>
      acceptRevisionProposal(
        fixture.proposal,
        changedArtifact,
        [fixture.version, newerVersion],
        fixture.evaluation,
        fixture.decision,
        LATER,
      ),
    ).toThrow(ProposalAcceptanceError);

    expect(
      checkProposalBase(fixture.proposal, fixture.supportingArtifact, [
        fixture.version,
        fixture.supportingVersion,
      ]),
    ).toMatchObject({ kind: 'wrong-artifact' });

    expect(checkProposalBase(fixture.proposal, fixture.artifact, [])).toMatchObject({
      kind: 'missing-version',
      role: 'base',
    });
  });

  it('requires a current base and exact passing evaluation', () => {
    const fixture = createFixture();
    expect(
      checkProposalAcceptability(
        fixture.proposal,
        fixture.artifact,
        [fixture.version],
        fixture.evaluation,
      ),
    ).toMatchObject({ acceptable: true });

    const failedEvaluation = EvaluationSchema.parse({
      ...fixture.evaluation,
      status: 'failed',
      protectedConstraintStatus: 'failed',
    });
    const result = checkProposalAcceptability(
      fixture.proposal,
      fixture.artifact,
      [fixture.version],
      failedEvaluation,
    );
    expect(result).toMatchObject({ acceptable: false });
    if (!result.acceptable) {
      expect(result.reasons).toContain('evaluation-not-passed');
      expect(result.reasons).toContain('protected-constraint-failed');
    }

    const tamperedProposal = RevisionProposalSchema.parse({
      ...fixture.proposal,
      rationale: 'A changed rationale that was never evaluated.',
    });
    const tampered = checkProposalAcceptability(
      tamperedProposal,
      fixture.artifact,
      [fixture.version],
      fixture.evaluation,
    );
    expect(tampered).toMatchObject({ acceptable: false });
    if (!tampered.acceptable) {
      expect(tampered.reasons).toContain('proposal-fingerprint-invalid');
    }
  });

  it('accepts a current unevaluated MVP proposal without inventing an evaluation', () => {
    const fixture = createFixture();
    const proposed = RevisionProposalSchema.parse({
      ...fixture.proposal,
      status: 'proposed',
      evaluationId: null,
    });
    const accepted = acceptRevisionProposal(
      proposed,
      fixture.artifact,
      [fixture.version],
      undefined,
      fixture.decision,
      LATER,
    );

    expect(accepted).toMatchObject({ status: 'accepted', evaluationId: null });
    expect(
      checkProposalAcceptability(
        RevisionProposalSchema.parse({ ...proposed, status: 'stale' }),
        fixture.artifact,
        [fixture.version],
        undefined,
      ),
    ).toMatchObject({ acceptable: false, reasons: ['proposal-not-decidable'] });
  });

  it('covers known uncertainty in the canonical proposal fingerprint', () => {
    const fixture = createFixture();
    const withUncertainty = RevisionProposalSchema.parse({
      ...fixture.proposal,
      knownUncertainty: 'The surrounding scene was not consulted.',
    });
    expect(computeProposalFingerprint(withUncertainty)).not.toBe(fixture.proposal.fingerprint);
  });

  it('rejects without changing the artifact or creating a version', () => {
    const fixture = createFixture();
    const artifactBefore = structuredClone(fixture.artifact);
    const versions = [fixture.version];
    const versionsBefore = structuredClone(versions);

    const rejectionDecision = DecisionSchema.parse({
      ...fixture.decision,
      id: createDecisionId(),
      decisionType: 'reject-proposal',
    });
    const rejected = rejectRevisionProposal(fixture.proposal, rejectionDecision, LATER);

    expect(rejected.status).toBe('rejected');
    expect(fixture.artifact).toEqual(artifactBefore);
    expect(versions).toEqual(versionsBefore);
  });
});

describe('aggregate invariants', () => {
  it('validates a fully linked project graph', () => {
    const fixture = createFixture();
    const result = validateWritingProjectGraph({
      project: fixture.project,
      artifacts: [fixture.artifact, fixture.supportingArtifact],
      artifactRelations: [fixture.relation],
      artifactVersions: [fixture.version, fixture.supportingVersion],
      conversations: [fixture.conversation],
      messages: [fixture.message],
      agentRuns: [fixture.run],
      toolActivities: [fixture.toolActivity],
      revisionProposals: [fixture.proposal],
      decisions: [],
      projectMemories: [fixture.memory],
      evaluations: [fixture.evaluation],
    });

    expect(result).toEqual({ valid: true, issues: [] });
  });

  it('validates accepted proposal history through its resulting version', () => {
    const fixture = createFixture();
    const resultVersionId = createArtifactVersionId();
    const acceptedProposal = acceptRevisionProposal(
      fixture.proposal,
      fixture.artifact,
      [fixture.version],
      fixture.evaluation,
      fixture.decision,
      LATER,
    );
    const committedDecision = transitionDecision(fixture.decision, 'committed', LATER, {
      resultVersionId,
    });
    const resultContent = applyRevisionProposal(fixture.proposal, fixture.version);
    const resultVersion = ArtifactVersionSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      kind: 'artifact-version',
      id: resultVersionId,
      projectId: fixture.project.id,
      artifactId: fixture.artifact.id,
      ordinal: 2,
      parentVersionId: fixture.version.id,
      content: resultContent,
      contentHash: hash(resultContent),
      origin: {
        type: 'proposal-acceptance',
        proposalId: fixture.proposal.id,
        decisionId: fixture.decision.id,
      },
      createdAt: LATER,
    });
    const currentArtifact = ArtifactSchema.parse({
      ...fixture.artifact,
      currentVersionId: resultVersionId,
      updatedAt: LATER,
    });

    const acceptedGraph = {
      project: fixture.project,
      artifacts: [currentArtifact, fixture.supportingArtifact],
      artifactRelations: [fixture.relation],
      artifactVersions: [fixture.version, resultVersion, fixture.supportingVersion],
      conversations: [fixture.conversation],
      messages: [fixture.message],
      agentRuns: [fixture.run],
      toolActivities: [fixture.toolActivity],
      revisionProposals: [acceptedProposal],
      decisions: [committedDecision],
      projectMemories: [fixture.memory],
      evaluations: [fixture.evaluation],
    };
    const result = validateWritingProjectGraph(acceptedGraph);

    expect(result).toEqual({ valid: true, issues: [] });

    const tamperedContent = 'The entire chapter was replaced outside the proposal.';
    const tamperedResultVersion = ArtifactVersionSchema.parse({
      ...resultVersion,
      content: tamperedContent,
      contentHash: hash(tamperedContent),
    });
    const tampered = validateWritingProjectGraph({
      ...acceptedGraph,
      artifactVersions: [fixture.version, tamperedResultVersion, fixture.supportingVersion],
    });
    expect(tampered.valid).toBe(false);
    if (!tampered.valid) {
      expect(tampered.issues.map((issue) => issue.code)).toContain(
        'accepted-proposal-result-content-invalid',
      );
    }
  });

  it('rejects any artifact version attributed to a rejected proposal', () => {
    const fixture = createFixture();
    const rejectionDecision = DecisionSchema.parse({
      ...fixture.decision,
      id: createDecisionId(),
      decisionType: 'reject-proposal',
    });
    const committedRejection = transitionDecision(rejectionDecision, 'committed', LATER);
    const rejectedProposal = rejectRevisionProposal(fixture.proposal, rejectionDecision, LATER);
    const maliciousVersionId = createArtifactVersionId();
    const maliciousVersion = ArtifactVersionSchema.parse({
      schemaVersion: CURRENT_SCHEMA_VERSION,
      kind: 'artifact-version',
      id: maliciousVersionId,
      projectId: fixture.project.id,
      artifactId: fixture.artifact.id,
      ordinal: 2,
      parentVersionId: fixture.version.id,
      content: fixture.hunk.replacementMarkdown,
      contentHash: hash(fixture.hunk.replacementMarkdown),
      origin: {
        type: 'proposal-acceptance',
        proposalId: fixture.proposal.id,
        decisionId: rejectionDecision.id,
      },
      createdAt: LATER,
    });
    const mutatedArtifact = ArtifactSchema.parse({
      ...fixture.artifact,
      currentVersionId: maliciousVersionId,
      updatedAt: LATER,
    });

    const result = validateWritingProjectGraph({
      project: fixture.project,
      artifacts: [mutatedArtifact, fixture.supportingArtifact],
      artifactRelations: [fixture.relation],
      artifactVersions: [fixture.version, maliciousVersion, fixture.supportingVersion],
      conversations: [fixture.conversation],
      messages: [fixture.message],
      agentRuns: [fixture.run],
      toolActivities: [fixture.toolActivity],
      revisionProposals: [rejectedProposal],
      decisions: [committedRejection],
      projectMemories: [fixture.memory],
      evaluations: [fixture.evaluation],
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.map((issue) => issue.code)).toContain(
        'rejected-proposal-created-version',
      );
    }
  });

  it.each([
    { decisionType: 'restore-version' as const, originType: 'restore' as const },
    { decisionType: 'undo-version' as const, originType: 'undo' as const },
  ])(
    'validates $originType provenance and rejects content that differs from its source',
    ({ decisionType, originType }) => {
      const fixture = createFixture();
      const editedContent = 'The lamp burned brightly.';
      const editedVersion = ArtifactVersionSchema.parse({
        ...fixture.version,
        id: createArtifactVersionId(),
        ordinal: 2,
        parentVersionId: fixture.version.id,
        content: editedContent,
        contentHash: hash(editedContent),
        origin: { type: 'writer-edit' },
        createdAt: LATER,
      });
      const resultVersionId = createArtifactVersionId();
      const restoreDecision = DecisionSchema.parse({
        ...fixture.decision,
        id: createDecisionId(),
        decisionType,
        target: {
          type: 'artifact-version',
          artifactId: fixture.artifact.id,
          sourceVersionId: fixture.version.id,
        },
      });
      const committedRestore = transitionDecision(restoreDecision, 'committed', LATER, {
        resultVersionId,
      });
      const restoredVersion = ArtifactVersionSchema.parse({
        ...fixture.version,
        id: resultVersionId,
        ordinal: 3,
        parentVersionId: editedVersion.id,
        origin: {
          type: originType,
          sourceVersionId: fixture.version.id,
          decisionId: restoreDecision.id,
        },
        createdAt: LATER,
      });
      const restoredArtifact = ArtifactSchema.parse({
        ...fixture.artifact,
        currentVersionId: restoredVersion.id,
        updatedAt: LATER,
      });
      const restoreGraph = {
        project: fixture.project,
        artifacts: [restoredArtifact, fixture.supportingArtifact],
        artifactRelations: [fixture.relation],
        artifactVersions: [
          fixture.version,
          editedVersion,
          restoredVersion,
          fixture.supportingVersion,
        ],
        conversations: [fixture.conversation],
        messages: [fixture.message],
        agentRuns: [fixture.run],
        toolActivities: [fixture.toolActivity],
        revisionProposals: [fixture.proposal],
        decisions: [committedRestore],
        projectMemories: [fixture.memory],
        evaluations: [fixture.evaluation],
      };

      expect(validateWritingProjectGraph(restoreGraph)).toEqual({ valid: true, issues: [] });

      const wrongContent = 'This does not match the selected source version.';
      const invalidRestore = ArtifactVersionSchema.parse({
        ...restoredVersion,
        content: wrongContent,
        contentHash: hash(wrongContent),
      });
      const invalid = validateWritingProjectGraph({
        ...restoreGraph,
        artifactVersions: [
          fixture.version,
          editedVersion,
          invalidRestore,
          fixture.supportingVersion,
        ],
      });
      expect(invalid.valid).toBe(false);
      if (!invalid.valid) {
        expect(invalid.issues.map((issue) => issue.code)).toContain(
          'restored-version-source-invalid',
        );
      }

      const wrongDecisionRestore = ArtifactVersionSchema.parse({
        ...restoredVersion,
        origin: { ...restoredVersion.origin, decisionId: createDecisionId() },
      });
      const invalidProvenance = validateWritingProjectGraph({
        ...restoreGraph,
        artifactVersions: [
          fixture.version,
          editedVersion,
          wrongDecisionRestore,
          fixture.supportingVersion,
        ],
      });
      expect(invalidProvenance.valid).toBe(false);
      if (!invalidProvenance.valid) {
        expect(invalidProvenance.issues.map((issue) => issue.code)).toContain(
          'restored-version-decision-invalid',
        );
      }
    },
  );

  it('detects invalid current-version ownership', () => {
    const fixture = createFixture();
    const invalidArtifact = ArtifactSchema.parse({
      ...fixture.artifact,
      currentVersionId: createArtifactVersionId(),
    });
    const result = validateWritingProjectGraph({
      project: fixture.project,
      artifacts: [invalidArtifact, fixture.supportingArtifact],
      artifactRelations: [fixture.relation],
      artifactVersions: [fixture.version, fixture.supportingVersion],
      conversations: [fixture.conversation],
      messages: [fixture.message],
      agentRuns: [fixture.run],
      toolActivities: [fixture.toolActivity],
      revisionProposals: [fixture.proposal],
      decisions: [],
      projectMemories: [fixture.memory],
      evaluations: [fixture.evaluation],
    });

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.issues.map((issue) => issue.code)).toContain(
        'artifact-current-version-invalid',
      );
    }
  });
});
