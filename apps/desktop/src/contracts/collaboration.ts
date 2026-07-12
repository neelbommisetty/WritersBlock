import {
  AgentRunIdSchema,
  ArtifactIdSchema,
  ArtifactVersionIdSchema,
  ConversationIdSchema,
  MessageIdSchema,
  ProjectIdSchema,
  RevisionProposalIdSchema,
  TextRangeSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { DESKTOP_PROTOCOL_VERSION } from './desktop-api.js';

export const MAX_COLLABORATION_INSTRUCTION_CHARACTERS = 12_000;
export const MAX_COLLABORATION_RESULT_CHARACTERS = 100_000;
export const MAX_COLLABORATION_CITATIONS = 100;
export const MAX_COLLABORATION_REPLACEMENT_CHARACTERS = 20_000;
export const MAX_PROPOSAL_REJECTION_REASON_CHARACTERS = 4_000;

export const CollaborationModeSchema = z.enum(['ask', 'review', 'revise']);

const RequestIdSchema = z.uuid();
const ProtocolVersionSchema = z.literal(DESKTOP_PROTOCOL_VERSION);

const RequestBaseSchema = z
  .object({
    protocolVersion: ProtocolVersionSchema,
    requestId: RequestIdSchema,
  })
  .strict();

export const CollaborationContextSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    range: TextRangeSchema,
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

const CollaborationRevisionContextSchema = CollaborationContextSchema.superRefine(
  (context, refinement) => {
    if (context.range.end <= context.range.start) {
      refinement.addIssue({
        code: 'custom',
        message: 'Revision requests require a non-empty selected range',
        path: ['range'],
      });
    }
  },
);

const RunAgentRequestFields = {
  instruction: z.string().trim().min(1).max(MAX_COLLABORATION_INSTRUCTION_CHARACTERS),
  projectId: ProjectIdSchema,
} as const;

export const RunAgentRequestSchema = z.discriminatedUnion('mode', [
  RequestBaseSchema.extend({
    ...RunAgentRequestFields,
    context: CollaborationContextSchema.nullable(),
    mode: z.enum(['ask', 'review']),
  }).strict(),
  RequestBaseSchema.extend({
    ...RunAgentRequestFields,
    context: CollaborationRevisionContextSchema,
    mode: z.literal('revise'),
  }).strict(),
]);

export const CancelAgentRequestSchema = RequestBaseSchema.extend({
  projectId: ProjectIdSchema,
  targetRequestId: RequestIdSchema,
}).strict();

const ProposalDecisionRequestFields = {
  projectId: ProjectIdSchema,
  proposalId: RevisionProposalIdSchema,
} as const;

export const DecideProposalRequestSchema = z.discriminatedUnion('action', [
  RequestBaseSchema.extend({
    ...ProposalDecisionRequestFields,
    action: z.literal('accept'),
  }).strict(),
  RequestBaseSchema.extend({
    ...ProposalDecisionRequestFields,
    action: z.literal('reject'),
    reason: z.string().trim().min(1).max(MAX_PROPOSAL_REJECTION_REASON_CHARACTERS).optional(),
  }).strict(),
]);

export const CollaborationCitationSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    artifactTitle: z.string().trim().min(1).max(240),
    range: TextRangeSchema.nullable(),
    versionId: ArtifactVersionIdSchema,
  })
  .strict();

const AgentRunValueBaseShape = {
  assistantMessageId: MessageIdSchema,
  citations: z.array(CollaborationCitationSchema).max(MAX_COLLABORATION_CITATIONS),
  conversationId: ConversationIdSchema,
  runId: AgentRunIdSchema,
  status: z.literal('completed'),
  text: z.string().min(1).max(MAX_COLLABORATION_RESULT_CHARACTERS),
} as const;

const AgentResponseValueSchema = z
  .object({
    ...AgentRunValueBaseShape,
    kind: z.literal('response'),
  })
  .strict();

export const CollaborationRevisionProposalSchema = z
  .object({
    artifactId: ArtifactIdSchema,
    artifactTitle: z.string().trim().min(1).max(240),
    baseVersionId: ArtifactVersionIdSchema,
    originalText: z.string().max(MAX_COLLABORATION_REPLACEMENT_CHARACTERS),
    proposalId: RevisionProposalIdSchema,
    range: TextRangeSchema,
    rationale: z.string().trim().min(1).max(4_000),
    replacementMarkdown: z.string().max(MAX_COLLABORATION_REPLACEMENT_CHARACTERS),
    status: z.enum(['proposed', 'stale']),
    uncertainty: z.string().trim().min(1).max(1_000).nullable(),
  })
  .strict();

const AgentProposalValueSchema = z
  .object({
    ...AgentRunValueBaseShape,
    kind: z.literal('proposal'),
    proposal: CollaborationRevisionProposalSchema,
  })
  .strict();

const AgentRunValueSchema = z.discriminatedUnion('kind', [
  AgentResponseValueSchema,
  AgentProposalValueSchema,
]);

export const AgentRunErrorCodeSchema = z.enum([
  'AUTHENTICATION_FAILED',
  'CANCELLED',
  'CONFIGURATION_REQUIRED',
  'INTERNAL_ERROR',
  'INVALID_REQUEST',
  'INVALID_RESPONSE',
  'PERSISTENCE_FAILED',
  'PROVIDER_RATE_LIMITED',
  'PROVIDER_RESPONSE_INVALID',
  'PROVIDER_UNAVAILABLE',
  'RUN_IN_PROGRESS',
  'STALE_PROJECT',
  'TOOL_FAILED',
  'UNAUTHORIZED_SENDER',
]);

export const AgentRunErrorSchema = z
  .object({
    code: AgentRunErrorCodeSchema,
    recoveryAction: z.enum(['configure-provider', 'reopen-project', 'retry']),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

export const RunAgentResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      requestId: RequestIdSchema,
      value: AgentRunValueSchema,
    })
    .strict(),
  z.object({ error: AgentRunErrorSchema, ok: z.literal(false) }).strict(),
]);

const CancelAgentValueSchema = z
  .object({
    status: z.enum(['cancel-requested', 'not-active']),
    targetRequestId: RequestIdSchema,
  })
  .strict();

export const CancelAgentResultSchema = z.discriminatedUnion('ok', [
  z
    .object({
      ok: z.literal(true),
      requestId: RequestIdSchema,
      value: CancelAgentValueSchema,
    })
    .strict(),
  z.object({ error: AgentRunErrorSchema, ok: z.literal(false) }).strict(),
]);

export const ProposalDecisionErrorSchema = z
  .object({
    code: z.enum([
      'INTERNAL_ERROR',
      'INVALID_REQUEST',
      'INVALID_RESPONSE',
      'NO_ACTIVE_PROJECT',
      'PROJECT_NEEDS_REVIEW',
      'PROPOSAL_ALREADY_DECIDED',
      'PROPOSAL_NOT_ACCEPTABLE',
      'PROPOSAL_NOT_FOUND',
      'RECOVERY_REQUIRED',
      'STALE_PROJECT',
      'STALE_PROPOSAL',
      'UNAUTHORIZED_SENDER',
    ]),
    recoveryAction: z.enum(['none', 'regenerate-proposal', 'reopen-project', 'retry']),
    requestId: RequestIdSchema.optional(),
  })
  .strict();

const ProposalDecisionValueBase = {
  outcome: z.enum(['already-applied', 'applied']),
  proposalId: RevisionProposalIdSchema,
} as const;

const ProposalDecisionValueSchema = z.discriminatedUnion('action', [
  z
    .object({
      ...ProposalDecisionValueBase,
      action: z.literal('accept'),
      artifactId: ArtifactIdSchema,
      proposalStatus: z.literal('accepted'),
      versionId: ArtifactVersionIdSchema,
    })
    .strict(),
  z
    .object({
      ...ProposalDecisionValueBase,
      action: z.literal('reject'),
      proposalStatus: z.literal('rejected'),
    })
    .strict(),
]);

export const DecideProposalResultSchema = z.discriminatedUnion('ok', [
  z
    .object({ ok: z.literal(true), requestId: RequestIdSchema, value: ProposalDecisionValueSchema })
    .strict(),
  z.object({ error: ProposalDecisionErrorSchema, ok: z.literal(false) }).strict(),
]);

export type AgentRunError = z.infer<typeof AgentRunErrorSchema>;
export type CancelAgentRequest = z.infer<typeof CancelAgentRequestSchema>;
export type CancelAgentResult = z.infer<typeof CancelAgentResultSchema>;
export type CollaborationCitation = z.infer<typeof CollaborationCitationSchema>;
export type CollaborationMode = z.infer<typeof CollaborationModeSchema>;
export type CollaborationRevisionProposal = z.infer<typeof CollaborationRevisionProposalSchema>;
export type DecideProposalRequest = z.infer<typeof DecideProposalRequestSchema>;
export type DecideProposalResult = z.infer<typeof DecideProposalResultSchema>;
export type ProposalDecisionError = z.infer<typeof ProposalDecisionErrorSchema>;
export type RunAgentRequest = z.infer<typeof RunAgentRequestSchema>;
export type RunAgentResult = z.infer<typeof RunAgentResultSchema>;
