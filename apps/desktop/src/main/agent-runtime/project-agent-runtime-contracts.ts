import {
  AgentRunIdSchema,
  ConversationIdSchema,
  GroundedCitationSchema,
  MessageIdSchema,
  ProjectIdSchema,
  RevisionProposalIdSchema,
  SourceManifestEntrySchema,
  TextRangeSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import {
  CollaborationModeSchema,
  MAX_COLLABORATION_REPLACEMENT_CHARACTERS,
} from '../../contracts/collaboration.js';

export const MAX_AGENT_INSTRUCTION_CHARACTERS = 12_000;
export const MAX_AGENT_INITIAL_SOURCES = 8;
export const MAX_AGENT_INITIAL_SOURCE_CHARACTERS = 40_000;
export const MAX_AGENT_CITATIONS = 100;

const InitialAgentSourceSchema = z
  .object({
    artifactId: SourceManifestEntrySchema.shape.source.shape.artifactId,
    category: SourceManifestEntrySchema.shape.category,
    range: TextRangeSchema,
    versionId: SourceManifestEntrySchema.shape.source.shape.versionId,
  })
  .strict();

export const ProjectAgentRunInputSchema = z
  .object({
    instruction: z.string().trim().min(1).max(MAX_AGENT_INSTRUCTION_CHARACTERS),
    mode: CollaborationModeSchema,
    projectId: ProjectIdSchema,
    sources: z.array(InitialAgentSourceSchema).max(MAX_AGENT_INITIAL_SOURCES).default([]),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.mode !== 'revise') return;
    const source = input.sources[0];
    if (
      input.sources.length !== 1 ||
      source?.category !== 'selected-text' ||
      source.range.end <= source.range.start
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Revision runs require exactly one non-empty selected-text source',
        path: ['sources'],
      });
    }
  });

const TokenUsageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative().nullable(),
    outputTokens: z.number().int().nonnegative().nullable(),
    totalTokens: z.number().int().nonnegative().nullable(),
  })
  .strict();

const ProjectAgentRunResultBaseShape = {
  assistantMessageId: MessageIdSchema,
  citations: z.array(GroundedCitationSchema).max(MAX_AGENT_CITATIONS),
  conversationId: ConversationIdSchema,
  runId: AgentRunIdSchema,
  text: z.string().min(1).max(100_000),
  usage: TokenUsageSchema,
} as const;

const ProjectAgentResponseResultSchema = z
  .object({
    ...ProjectAgentRunResultBaseShape,
    kind: z.literal('response'),
  })
  .strict();

export const ProjectRevisionProposalProjectionSchema = z
  .object({
    artifactId: SourceManifestEntrySchema.shape.source.shape.artifactId,
    artifactTitle: z.string().trim().min(1).max(240),
    baseVersionId: SourceManifestEntrySchema.shape.source.shape.versionId,
    originalText: z.string().max(MAX_COLLABORATION_REPLACEMENT_CHARACTERS),
    proposalId: RevisionProposalIdSchema,
    range: TextRangeSchema,
    rationale: z.string().trim().min(1).max(4_000),
    replacementMarkdown: z.string().max(MAX_COLLABORATION_REPLACEMENT_CHARACTERS),
    status: z.literal('proposed'),
    uncertainty: z.string().trim().min(1).max(1_000).nullable(),
  })
  .strict();

const ProjectAgentProposalResultSchema = z
  .object({
    ...ProjectAgentRunResultBaseShape,
    kind: z.literal('proposal'),
    proposal: ProjectRevisionProposalProjectionSchema,
  })
  .strict();

export const ProjectAgentRunResultSchema = z.discriminatedUnion('kind', [
  ProjectAgentResponseResultSchema,
  ProjectAgentProposalResultSchema,
]);

export type ProjectAgentRunInput = z.input<typeof ProjectAgentRunInputSchema>;
export type ProjectAgentRunResult = z.infer<typeof ProjectAgentRunResultSchema>;
