import { z } from 'zod';

import {
  AgentRunIdSchema,
  ArtifactIdSchema,
  ArtifactRelationIdSchema,
  ArtifactVersionIdSchema,
  ConversationIdSchema,
  DecisionIdSchema,
  EvaluationIdSchema,
  MessageIdSchema,
  ProjectIdSchema,
  ProjectMemoryIdSchema,
  RevisionHunkIdSchema,
  RevisionProposalIdSchema,
  ToolActivityIdSchema,
} from './ids.js';

export const CURRENT_SCHEMA_VERSION = 1 as const;

export const TimestampSchema = z.iso
  .datetime({ offset: true })
  .refine((value) => value.endsWith('Z'), 'Timestamps must be normalized to UTC')
  .brand<'Timestamp'>();
export type Timestamp = z.infer<typeof TimestampSchema>;

export const ContentHashSchema = z
  .string()
  .regex(/^sha256:[0-9a-f]{64}$/, 'Expected a lowercase sha256 content hash')
  .brand<'ContentHash'>();
export type ContentHash = z.infer<typeof ContentHashSchema>;

const KeySchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, 'Expected a kebab-case key');

const NonEmptyTextSchema = z.string().trim().min(1);

function addTimestampOrderIssue(
  value: { createdAt: string; updatedAt: string },
  context: z.RefinementCtx,
): void {
  if (Date.parse(value.updatedAt) < Date.parse(value.createdAt)) {
    context.addIssue({
      code: 'custom',
      path: ['updatedAt'],
      message: 'updatedAt cannot precede createdAt',
    });
  }
}

function addLifecycleTimestampIssues(
  value: {
    createdAt: string;
    updatedAt: string;
    startedAt: string | null;
    completedAt: string | null;
  },
  context: z.RefinementCtx,
): void {
  if (value.startedAt !== null && Date.parse(value.startedAt) < Date.parse(value.createdAt)) {
    context.addIssue({
      code: 'custom',
      path: ['startedAt'],
      message: 'startedAt cannot precede createdAt',
    });
  }
  const completionFloor = value.startedAt ?? value.createdAt;
  if (value.completedAt !== null && Date.parse(value.completedAt) < Date.parse(completionFloor)) {
    context.addIssue({
      code: 'custom',
      path: ['completedAt'],
      message: 'completedAt cannot precede the lifecycle start',
    });
  }
  if (value.completedAt !== null && Date.parse(value.completedAt) > Date.parse(value.updatedAt)) {
    context.addIssue({
      code: 'custom',
      path: ['completedAt'],
      message: 'completedAt cannot follow updatedAt',
    });
  }
}

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.null(),
    z.boolean(),
    z.number().finite(),
    z.string(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

/** A half-open range `[start, end)` using JavaScript UTF-16 code-unit offsets. */
export const TextRangeSchema = z
  .object({
    unit: z.literal('utf16-code-unit'),
    start: z.number().int().nonnegative(),
    end: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((range, context) => {
    if (range.end < range.start) {
      context.addIssue({
        code: 'custom',
        path: ['end'],
        message: 'Range end cannot precede range start',
      });
    }
  });
export type TextRange = z.infer<typeof TextRangeSchema>;

export const ArtifactVersionRefSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    versionId: ArtifactVersionIdSchema,
    range: TextRangeSchema.nullable(),
  })
  .strict();
export type ArtifactVersionRef = z.infer<typeof ArtifactVersionRefSchema>;

export const GroundedCitationSchema = z
  .object({
    artifact: ArtifactVersionRefSchema,
    artifactTitle: NonEmptyTextSchema,
    excerpt: z.string().max(1_000).nullable(),
    locationLabel: z.string().trim().min(1).max(240).nullable(),
    reason: NonEmptyTextSchema,
  })
  .strict()
  .superRefine((citation, context) => {
    if (citation.excerpt === null && citation.locationLabel === null) {
      context.addIssue({
        code: 'custom',
        path: ['excerpt'],
        message: 'A citation requires an excerpt or location label',
      });
    }
  });
export type GroundedCitation = z.infer<typeof GroundedCitationSchema>;

export const WorkflowRefSchema = z
  .object({
    key: KeySchema,
    version: z.string().trim().min(1).max(100),
  })
  .strict();
export type WorkflowRef = z.infer<typeof WorkflowRefSchema>;

export const ModelRefSchema = z
  .object({
    provider: KeySchema,
    model: z.string().trim().min(1).max(200),
  })
  .strict();
export type ModelRef = z.infer<typeof ModelRefSchema>;

export const SourceManifestEntrySchema = z
  .object({
    source: ArtifactVersionRefSchema,
    category: z.enum([
      'selected-text',
      'citation',
      'project-guidance',
      'protected-decision',
      'confirmed-memory',
      'continuity-evidence',
    ]),
    contentHash: ContentHashSchema,
  })
  .strict();
export type SourceManifestEntry = z.infer<typeof SourceManifestEntrySchema>;

export const AgentOutputProvenanceSchema = z
  .object({
    runId: AgentRunIdSchema,
    instructionMessageId: MessageIdSchema,
    sources: z.array(SourceManifestEntrySchema),
    model: ModelRefSchema,
    workflow: WorkflowRefSchema,
  })
  .strict();
export type AgentOutputProvenance = z.infer<typeof AgentOutputProvenanceSchema>;

export const BUILTIN_ARTIFACT_TYPES = {
  manuscript: { key: 'manuscript', label: 'Manuscript' },
  outline: { key: 'outline', label: 'Outline' },
  characterNotes: { key: 'character-notes', label: 'Character notes' },
  worldNotes: { key: 'world-notes', label: 'World notes' },
  timeline: { key: 'timeline', label: 'Timeline' },
  research: { key: 'research', label: 'Research' },
  voiceGuide: { key: 'voice-guide', label: 'Voice guide' },
  creativeBrief: { key: 'creative-brief', label: 'Creative brief' },
  protectedDecisions: {
    key: 'protected-decisions',
    label: 'Protected decisions',
  },
  other: { key: 'other', label: 'Other' },
} as const;

export const ArtifactTypeSchema = z
  .object({
    key: KeySchema,
    label: z.string().trim().min(1).max(120),
  })
  .strict();
export type ArtifactType = z.infer<typeof ArtifactTypeSchema>;

export const BUILTIN_ARTIFACT_RELATION_KINDS = {
  contains: { key: 'contains', label: 'Contains' },
  continues: { key: 'continues', label: 'Continues' },
  references: { key: 'references', label: 'References' },
  supports: { key: 'supports', label: 'Supports' },
  contradicts: { key: 'contradicts', label: 'Contradicts' },
  governs: { key: 'governs', label: 'Governs' },
  constrains: { key: 'constrains', label: 'Constrains' },
  derivedFrom: { key: 'derived-from', label: 'Derived from' },
} as const;

export const ArtifactRelationKindSchema = z
  .object({
    key: KeySchema,
    label: z.string().trim().min(1).max(120),
  })
  .strict();
export type ArtifactRelationKind = z.infer<typeof ArtifactRelationKindSchema>;

const DurableRecordShape = {
  schemaVersion: z.literal(CURRENT_SCHEMA_VERSION),
} as const;

export const ProjectSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('project'),
    id: ProjectIdSchema,
    name: z.string().trim().min(1).max(240),
    description: z.string().trim().max(4_000).nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine(addTimestampOrderIssue);
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectRelativeMarkdownPathSchema = z
  .string()
  .min(1)
  .max(1_024)
  .superRefine((path, context) => {
    const segments = path.split('/');
    if (
      path.startsWith('/') ||
      path.includes('\\') ||
      path.includes('\0') ||
      /^[a-zA-Z]:/.test(path) ||
      path !== path.normalize('NFC') ||
      segments.some((segment) => segment === '' || segment === '.' || segment === '..')
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Expected a safe project-relative path',
      });
    }
    if (!path.toLowerCase().endsWith('.md')) {
      context.addIssue({
        code: 'custom',
        message: 'Canonical artifact paths must use the .md extension',
      });
    }
    if (segments[0]?.toLowerCase() === '.writersblock') {
      context.addIssue({
        code: 'custom',
        message: 'Canonical artifact paths cannot use the reserved .writersblock directory',
      });
    }
  });

export type ProjectRelativeMarkdownPath = z.infer<typeof ProjectRelativeMarkdownPathSchema>;

export function projectRelativeMarkdownPathKey(path: ProjectRelativeMarkdownPath): string {
  return ProjectRelativeMarkdownPathSchema.parse(path).normalize('NFC').toLowerCase();
}

export const ArtifactSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('artifact'),
    id: ArtifactIdSchema,
    projectId: ProjectIdSchema,
    artifactType: ArtifactTypeSchema,
    title: z.string().trim().min(1).max(240),
    relativePath: ProjectRelativeMarkdownPathSchema,
    canonicalStatus: z.enum(['canonical', 'non-canonical']),
    lifecycleStatus: z.enum(['active', 'archived']),
    currentVersionId: ArtifactVersionIdSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine(addTimestampOrderIssue);
export type Artifact = z.infer<typeof ArtifactSchema>;

export const ArtifactRelationSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('artifact-relation'),
    id: ArtifactRelationIdSchema,
    projectId: ProjectIdSchema,
    fromArtifactId: ArtifactIdSchema,
    toArtifactId: ArtifactIdSchema,
    relation: ArtifactRelationKindSchema,
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((relation, context) => {
    addTimestampOrderIssue(relation, context);
    if (relation.fromArtifactId === relation.toArtifactId) {
      context.addIssue({
        code: 'custom',
        path: ['toArtifactId'],
        message: 'An artifact relation cannot point to itself',
      });
    }
  });
export type ArtifactRelation = z.infer<typeof ArtifactRelationSchema>;

export const ArtifactVersionOriginSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('import'),
      sourcePath: z.string().min(1).max(4_096),
      sourceContentHash: ContentHashSchema,
    })
    .strict(),
  z
    .object({
      type: z.enum(['writer-edit', 'autosave', 'recovery']),
    })
    .strict(),
  z
    .object({
      type: z.literal('proposal-acceptance'),
      proposalId: RevisionProposalIdSchema,
      decisionId: DecisionIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.enum(['restore', 'undo']),
      sourceVersionId: ArtifactVersionIdSchema,
      decisionId: DecisionIdSchema,
    })
    .strict(),
]);
export type ArtifactVersionOrigin = z.infer<typeof ArtifactVersionOriginSchema>;

export const ArtifactVersionSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('artifact-version'),
    id: ArtifactVersionIdSchema,
    projectId: ProjectIdSchema,
    artifactId: ArtifactIdSchema,
    ordinal: z.number().int().positive(),
    parentVersionId: ArtifactVersionIdSchema.nullable(),
    content: z.string(),
    contentHash: ContentHashSchema,
    origin: ArtifactVersionOriginSchema,
    createdAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((version, context) => {
    if (version.parentVersionId === version.id) {
      context.addIssue({
        code: 'custom',
        path: ['parentVersionId'],
        message: 'An artifact version cannot be its own parent',
      });
    }
    if (
      (version.origin.type === 'restore' || version.origin.type === 'undo') &&
      version.origin.sourceVersionId === version.id
    ) {
      context.addIssue({
        code: 'custom',
        path: ['origin', 'sourceVersionId'],
        message: 'A version cannot restore itself',
      });
    }
  });
export type ArtifactVersion = z.infer<typeof ArtifactVersionSchema>;

export const ConversationSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('conversation'),
    id: ConversationIdSchema,
    projectId: ProjectIdSchema,
    title: z.string().trim().min(1).max(240),
    status: z.enum(['active', 'archived']),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine(addTimestampOrderIssue);
export type Conversation = z.infer<typeof ConversationSchema>;

export const MessageSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('message'),
    id: MessageIdSchema,
    projectId: ProjectIdSchema,
    conversationId: ConversationIdSchema,
    role: z.enum(['writer', 'assistant']),
    content: z.string(),
    citations: z.array(GroundedCitationSchema),
    provenance: AgentOutputProvenanceSchema.nullable(),
    createdAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((message, context) => {
    if (message.role === 'assistant' && message.provenance === null) {
      context.addIssue({
        code: 'custom',
        path: ['provenance'],
        message: 'Assistant messages require agent provenance',
      });
    }
    if (message.role === 'writer' && message.provenance !== null) {
      context.addIssue({
        code: 'custom',
        path: ['provenance'],
        message: 'Writer messages cannot carry agent provenance',
      });
    }
  });
export type Message = z.infer<typeof MessageSchema>;

export const AgentRunStatusSchema = z.enum([
  'queued',
  'running',
  'cancel-requested',
  'succeeded',
  'failed',
  'cancelled',
]);
export type AgentRunStatus = z.infer<typeof AgentRunStatusSchema>;

export const SafeErrorSchema = z
  .object({
    code: KeySchema,
    message: z.string().trim().min(1).max(1_000),
    retryable: z.boolean(),
  })
  .strict();
export type SafeError = z.infer<typeof SafeErrorSchema>;

export const AgentRunSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('agent-run'),
    id: AgentRunIdSchema,
    projectId: ProjectIdSchema,
    conversationId: ConversationIdSchema.nullable(),
    instructionMessageId: MessageIdSchema,
    workflow: WorkflowRefSchema,
    model: ModelRefSchema,
    sourceManifest: z.array(SourceManifestEntrySchema),
    status: AgentRunStatusSchema,
    error: SafeErrorSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema.nullable(),
  })
  .passthrough()
  .superRefine((run, context) => {
    addTimestampOrderIssue(run, context);
    addLifecycleTimestampIssues(run, context);
    const active = run.status === 'running' || run.status === 'cancel-requested';
    const terminal = ['succeeded', 'failed', 'cancelled'].includes(run.status);

    if (run.status === 'queued' && (run.startedAt !== null || run.completedAt !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'A queued run cannot have started or completed timestamps',
      });
    }
    if (active && (run.startedAt === null || run.completedAt !== null)) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'An active run requires startedAt and cannot have completedAt',
      });
    }
    if (terminal && run.completedAt === null) {
      context.addIssue({
        code: 'custom',
        path: ['completedAt'],
        message: 'A terminal run requires completedAt',
      });
    }
    if ((run.status === 'succeeded' || run.status === 'failed') && run.startedAt === null) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'A completed run requires startedAt',
      });
    }
    if (run.status === 'failed' && run.error === null) {
      context.addIssue({
        code: 'custom',
        path: ['error'],
        message: 'A failed run requires safe error metadata',
      });
    }
    if (run.status !== 'failed' && run.error !== null) {
      context.addIssue({
        code: 'custom',
        path: ['error'],
        message: 'Only failed runs may carry error metadata',
      });
    }
  });
export type AgentRun = z.infer<typeof AgentRunSchema>;

export const ToolActivityStatusSchema = z.enum([
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
]);
export type ToolActivityStatus = z.infer<typeof ToolActivityStatusSchema>;

export const ToolActivitySchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('tool-activity'),
    id: ToolActivityIdSchema,
    projectId: ProjectIdSchema,
    runId: AgentRunIdSchema,
    sequence: z.number().int().nonnegative(),
    tool: KeySchema,
    input: JsonValueSchema,
    output: JsonValueSchema.nullable(),
    status: ToolActivityStatusSchema,
    error: SafeErrorSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema.nullable(),
  })
  .passthrough()
  .superRefine((activity, context) => {
    addTimestampOrderIssue(activity, context);
    addLifecycleTimestampIssues(activity, context);
    const terminal = ['succeeded', 'failed', 'cancelled'].includes(activity.status);
    if (activity.status === 'queued' && activity.startedAt !== null) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'A queued tool activity cannot have startedAt',
      });
    }
    if (activity.status === 'running' && activity.startedAt === null) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'A running tool activity requires startedAt',
      });
    }
    if (!terminal && activity.completedAt !== null) {
      context.addIssue({
        code: 'custom',
        path: ['completedAt'],
        message: 'Only terminal tool activity can have completedAt',
      });
    }
    if (terminal && activity.completedAt === null) {
      context.addIssue({
        code: 'custom',
        path: ['completedAt'],
        message: 'Terminal tool activity requires completedAt',
      });
    }
    if (activity.status === 'failed' && activity.error === null) {
      context.addIssue({
        code: 'custom',
        path: ['error'],
        message: 'Failed tool activity requires safe error metadata',
      });
    }
    if (activity.status !== 'failed' && activity.error !== null) {
      context.addIssue({
        code: 'custom',
        path: ['error'],
        message: 'Only failed tool activity may carry error metadata',
      });
    }
  });
export type ToolActivity = z.infer<typeof ToolActivitySchema>;

export const ProtectedConstraintSchema = z
  .object({
    statement: NonEmptyTextSchema,
    source: ArtifactVersionRefSchema.nullable(),
  })
  .strict();
export type ProtectedConstraint = z.infer<typeof ProtectedConstraintSchema>;

export const RevisionHunkSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('revision-hunk'),
    id: RevisionHunkIdSchema,
    projectId: ProjectIdSchema,
    proposalId: RevisionProposalIdSchema,
    targetArtifactId: ArtifactIdSchema,
    baseVersionId: ArtifactVersionIdSchema,
    ordinal: z.number().int().nonnegative(),
    range: TextRangeSchema,
    originalText: z.string(),
    originalTextHash: ContentHashSchema,
    replacementMarkdown: z.string(),
    createdAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((hunk, context) => {
    if (hunk.originalText.length !== hunk.range.end - hunk.range.start) {
      context.addIssue({
        code: 'custom',
        path: ['originalText'],
        message: 'Original text length must match the UTF-16 range length',
      });
    }
  });
export type RevisionHunk = z.infer<typeof RevisionHunkSchema>;

export const RevisionProposalStatusSchema = z.enum([
  'proposed',
  'ready',
  'blocked',
  'accepted',
  'rejected',
  'stale',
  'superseded',
]);
export type RevisionProposalStatus = z.infer<typeof RevisionProposalStatusSchema>;

export const RevisionProposalSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('revision-proposal'),
    id: RevisionProposalIdSchema,
    projectId: ProjectIdSchema,
    targetArtifactId: ArtifactIdSchema,
    baseVersionId: ArtifactVersionIdSchema,
    targetRange: TextRangeSchema,
    hunks: z.array(RevisionHunkSchema).min(1),
    instruction: NonEmptyTextSchema,
    rationale: NonEmptyTextSchema,
    knownUncertainty: NonEmptyTextSchema.nullable().default(null),
    protectedConstraints: z.array(ProtectedConstraintSchema),
    citations: z.array(GroundedCitationSchema),
    provenance: AgentOutputProvenanceSchema,
    fingerprint: ContentHashSchema,
    revisionAttempt: z.number().int().min(0).max(1),
    previousProposalId: RevisionProposalIdSchema.nullable(),
    status: RevisionProposalStatusSchema,
    evaluationId: EvaluationIdSchema.nullable(),
    decisionId: DecisionIdSchema.nullable(),
    supersededByProposalId: RevisionProposalIdSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((proposal, context) => {
    addTimestampOrderIssue(proposal, context);

    if (proposal.revisionAttempt === 0 && proposal.previousProposalId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['previousProposalId'],
        message: 'An initial proposal cannot have a previous proposal',
      });
    }
    if (proposal.revisionAttempt === 1 && proposal.previousProposalId === null) {
      context.addIssue({
        code: 'custom',
        path: ['previousProposalId'],
        message: 'A self-revised proposal requires its previous proposal',
      });
    }
    if (proposal.previousProposalId === proposal.id) {
      context.addIssue({
        code: 'custom',
        path: ['previousProposalId'],
        message: 'A proposal cannot follow itself',
      });
    }

    const evaluationRequired = ['ready', 'blocked'].includes(proposal.status);
    if (evaluationRequired && proposal.evaluationId === null) {
      context.addIssue({
        code: 'custom',
        path: ['evaluationId'],
        message: 'This proposal state requires a persisted evaluation',
      });
    }
    if (['accepted', 'rejected'].includes(proposal.status) && proposal.decisionId === null) {
      context.addIssue({
        code: 'custom',
        path: ['decisionId'],
        message: 'Accepted and rejected proposals require a decision',
      });
    }
    if (!['accepted', 'rejected'].includes(proposal.status) && proposal.decisionId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['decisionId'],
        message: 'Only accepted and rejected proposals may reference a decision',
      });
    }
    if (proposal.status === 'superseded' && proposal.supersededByProposalId === null) {
      context.addIssue({
        code: 'custom',
        path: ['supersededByProposalId'],
        message: 'A superseded proposal requires its replacement',
      });
    }
    if (proposal.status !== 'superseded' && proposal.supersededByProposalId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['supersededByProposalId'],
        message: 'Only a superseded proposal may reference its replacement',
      });
    }
    if (proposal.supersededByProposalId === proposal.id) {
      context.addIssue({
        code: 'custom',
        path: ['supersededByProposalId'],
        message: 'A proposal cannot supersede itself',
      });
    }

    const seenHunkIds = new Set<string>();
    const seenOrdinals = new Set<number>();
    let previousEnd = proposal.targetRange.start;
    for (const [index, hunk] of proposal.hunks.entries()) {
      if (
        hunk.projectId !== proposal.projectId ||
        hunk.proposalId !== proposal.id ||
        hunk.targetArtifactId !== proposal.targetArtifactId ||
        hunk.baseVersionId !== proposal.baseVersionId
      ) {
        context.addIssue({
          code: 'custom',
          path: ['hunks', index],
          message: 'Hunk identity and ownership must match its proposal',
        });
      }
      if (
        hunk.range.start < proposal.targetRange.start ||
        hunk.range.end > proposal.targetRange.end
      ) {
        context.addIssue({
          code: 'custom',
          path: ['hunks', index, 'range'],
          message: 'Every hunk must be contained by the proposal target range',
        });
      }
      if (hunk.range.start < previousEnd) {
        context.addIssue({
          code: 'custom',
          path: ['hunks', index, 'range'],
          message: 'Hunks must be ordered and non-overlapping',
        });
      }
      if (seenOrdinals.has(hunk.ordinal)) {
        context.addIssue({
          code: 'custom',
          path: ['hunks', index, 'ordinal'],
          message: 'Hunk ordinals must be unique',
        });
      }
      if (seenHunkIds.has(hunk.id)) {
        context.addIssue({
          code: 'custom',
          path: ['hunks', index, 'id'],
          message: 'Hunk identifiers must be unique within a proposal',
        });
      }
      seenHunkIds.add(hunk.id);
      seenOrdinals.add(hunk.ordinal);
      previousEnd = hunk.range.end;
    }
  });
export type RevisionProposal = z.infer<typeof RevisionProposalSchema>;

export const WriterActorSchema = z
  .object({
    type: z.literal('writer'),
  })
  .strict();
export type WriterActor = z.infer<typeof WriterActorSchema>;

export const DecisionStatusSchema = z.enum(['pending', 'committed', 'aborted']);
export type DecisionStatus = z.infer<typeof DecisionStatusSchema>;

export const DecisionTargetSchema = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('proposal'),
      proposalId: RevisionProposalIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('artifact-version'),
      artifactId: ArtifactIdSchema,
      sourceVersionId: ArtifactVersionIdSchema,
    })
    .strict(),
  z
    .object({
      type: z.literal('project-memory'),
      memoryId: ProjectMemoryIdSchema,
    })
    .strict(),
]);
export type DecisionTarget = z.infer<typeof DecisionTargetSchema>;

export const DecisionSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('decision'),
    id: DecisionIdSchema,
    projectId: ProjectIdSchema,
    decisionType: z.enum([
      'accept-proposal',
      'reject-proposal',
      'restore-version',
      'undo-version',
      'confirm-memory',
      'deactivate-memory',
    ]),
    target: DecisionTargetSchema,
    status: DecisionStatusSchema,
    actor: WriterActorSchema,
    reason: z.string().trim().min(1).max(4_000).nullable(),
    resultVersionId: ArtifactVersionIdSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((decision, context) => {
    addTimestampOrderIssue(decision, context);
    const proposalDecision = ['accept-proposal', 'reject-proposal'].includes(decision.decisionType);
    const versionDecision = ['restore-version', 'undo-version'].includes(decision.decisionType);
    const memoryDecision = ['confirm-memory', 'deactivate-memory'].includes(decision.decisionType);
    if (proposalDecision && decision.target.type !== 'proposal') {
      context.addIssue({
        code: 'custom',
        path: ['target'],
        message: 'Proposal decisions require a proposal target',
      });
    }
    if (versionDecision && decision.target.type !== 'artifact-version') {
      context.addIssue({
        code: 'custom',
        path: ['target'],
        message: 'Restore and undo decisions require an artifact version target',
      });
    }
    if (memoryDecision && decision.target.type !== 'project-memory') {
      context.addIssue({
        code: 'custom',
        path: ['target'],
        message: 'Memory decisions require a project memory target',
      });
    }
    const createsVersion = ['accept-proposal', 'restore-version', 'undo-version'].includes(
      decision.decisionType,
    );
    if (decision.status === 'committed' && createsVersion && decision.resultVersionId === null) {
      context.addIssue({
        code: 'custom',
        path: ['resultVersionId'],
        message: 'This committed decision requires its resulting version',
      });
    }
    if ((decision.status !== 'committed' || !createsVersion) && decision.resultVersionId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['resultVersionId'],
        message: 'Only a committed version-creating decision may have a resulting version',
      });
    }
  });
export type Decision = z.infer<typeof DecisionSchema>;

export const ProjectMemoryScopeSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('project') }).strict(),
  z.object({ type: z.literal('artifact'), artifactId: ArtifactIdSchema }).strict(),
  z.object({ type: z.literal('artifact-type'), artifactType: ArtifactTypeSchema }).strict(),
  z
    .object({
      type: z.literal('range'),
      artifact: ArtifactVersionRefSchema,
    })
    .strict(),
]);
export type ProjectMemoryScope = z.infer<typeof ProjectMemoryScopeSchema>;

export const ProjectMemorySourceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('message'), messageId: MessageIdSchema }).strict(),
  z.object({ type: z.literal('decision'), decisionId: DecisionIdSchema }).strict(),
  z
    .object({
      type: z.literal('proposal-feedback'),
      proposalId: RevisionProposalIdSchema,
      decisionId: DecisionIdSchema,
    })
    .strict(),
  z.object({ type: z.literal('writer-entry') }).strict(),
]);
export type ProjectMemorySource = z.infer<typeof ProjectMemorySourceSchema>;

export const ProjectMemorySchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('project-memory'),
    id: ProjectMemoryIdSchema,
    projectId: ProjectIdSchema,
    statement: NonEmptyTextSchema,
    scope: ProjectMemoryScopeSchema,
    source: ProjectMemorySourceSchema,
    origin: z.enum(['explicit', 'inferred']),
    confidence: z.number().finite().min(0).max(1),
    status: z.enum(['suggested', 'active', 'inactive', 'deleted']),
    confirmationDecisionId: DecisionIdSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
  })
  .passthrough()
  .superRefine((memory, context) => {
    addTimestampOrderIssue(memory, context);
    if (
      memory.origin === 'inferred' &&
      memory.status === 'active' &&
      memory.confirmationDecisionId === null
    ) {
      context.addIssue({
        code: 'custom',
        path: ['confirmationDecisionId'],
        message: 'An inferred memory requires explicit confirmation before activation',
      });
    }
    if (memory.status === 'suggested' && memory.confirmationDecisionId !== null) {
      context.addIssue({
        code: 'custom',
        path: ['confirmationDecisionId'],
        message: 'A suggested memory cannot already be confirmed',
      });
    }
  });
export type ProjectMemory = z.infer<typeof ProjectMemorySchema>;

export const EvaluationFindingSchema = z
  .object({
    criterion: KeySchema,
    outcome: z.enum(['passed', 'failed', 'uncertain']),
    rationale: NonEmptyTextSchema,
    citations: z.array(GroundedCitationSchema),
  })
  .strict();
export type EvaluationFinding = z.infer<typeof EvaluationFindingSchema>;

export const EvaluationStatusSchema = z.enum([
  'pending',
  'running',
  'passed',
  'failed',
  'errored',
  'cancelled',
]);
export type EvaluationStatus = z.infer<typeof EvaluationStatusSchema>;

export const EvaluationSchema = z
  .object({
    ...DurableRecordShape,
    kind: z.literal('evaluation'),
    id: EvaluationIdSchema,
    projectId: ProjectIdSchema,
    proposalId: RevisionProposalIdSchema,
    runId: AgentRunIdSchema,
    rubric: WorkflowRefSchema,
    proposalFingerprint: ContentHashSchema,
    status: EvaluationStatusSchema,
    protectedConstraintStatus: z.enum(['pending', 'passed', 'failed']),
    findings: z.array(EvaluationFindingSchema),
    provenance: AgentOutputProvenanceSchema,
    error: SafeErrorSchema.nullable(),
    createdAt: TimestampSchema,
    updatedAt: TimestampSchema,
    startedAt: TimestampSchema.nullable(),
    completedAt: TimestampSchema.nullable(),
  })
  .passthrough()
  .superRefine((evaluation, context) => {
    addTimestampOrderIssue(evaluation, context);
    addLifecycleTimestampIssues(evaluation, context);
    if (evaluation.runId !== evaluation.provenance.runId) {
      context.addIssue({
        code: 'custom',
        path: ['provenance', 'runId'],
        message: 'Evaluation runId must match its provenance runId',
      });
    }
    const terminal = ['passed', 'failed', 'errored', 'cancelled'].includes(evaluation.status);
    if (evaluation.status === 'pending' && evaluation.startedAt !== null) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'A pending evaluation cannot have startedAt',
      });
    }
    if (evaluation.status === 'running' && evaluation.startedAt === null) {
      context.addIssue({
        code: 'custom',
        path: ['startedAt'],
        message: 'A running evaluation requires startedAt',
      });
    }
    if (!terminal && evaluation.completedAt !== null) {
      context.addIssue({
        code: 'custom',
        path: ['completedAt'],
        message: 'Only a terminal evaluation may have completedAt',
      });
    }
    if (terminal && evaluation.completedAt === null) {
      context.addIssue({
        code: 'custom',
        path: ['completedAt'],
        message: 'A terminal evaluation requires completedAt',
      });
    }
    if (evaluation.status === 'passed' && evaluation.protectedConstraintStatus !== 'passed') {
      context.addIssue({
        code: 'custom',
        path: ['protectedConstraintStatus'],
        message: 'A passing evaluation must pass protected constraints',
      });
    }
    if (evaluation.status === 'errored' && evaluation.error === null) {
      context.addIssue({
        code: 'custom',
        path: ['error'],
        message: 'An errored evaluation requires safe error metadata',
      });
    }
    if (evaluation.status !== 'errored' && evaluation.error !== null) {
      context.addIssue({
        code: 'custom',
        path: ['error'],
        message: 'Only an errored evaluation may carry error metadata',
      });
    }
  });
export type Evaluation = z.infer<typeof EvaluationSchema>;

export const WritingProjectRecordSchema = z.discriminatedUnion('kind', [
  ProjectSchema,
  ArtifactSchema,
  ArtifactRelationSchema,
  ArtifactVersionSchema,
  ConversationSchema,
  MessageSchema,
  AgentRunSchema,
  ToolActivitySchema,
  RevisionProposalSchema,
  DecisionSchema,
  ProjectMemorySchema,
  EvaluationSchema,
]);
export type WritingProjectRecord = z.infer<typeof WritingProjectRecordSchema>;
