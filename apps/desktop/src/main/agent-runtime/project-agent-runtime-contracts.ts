import {
  AgentRunIdSchema,
  ConversationIdSchema,
  GroundedCitationSchema,
  MessageIdSchema,
  ProjectIdSchema,
  SourceManifestEntrySchema,
  TextRangeSchema,
} from '@writers-block/writing-project-domain';
import { z } from 'zod';

import { CollaborationModeSchema } from '../../contracts/collaboration.js';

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
  .strict();

const TokenUsageSchema = z
  .object({
    inputTokens: z.number().int().nonnegative().nullable(),
    outputTokens: z.number().int().nonnegative().nullable(),
    totalTokens: z.number().int().nonnegative().nullable(),
  })
  .strict();

export const ProjectAgentRunResultSchema = z
  .object({
    assistantMessageId: MessageIdSchema,
    citations: z.array(GroundedCitationSchema).max(MAX_AGENT_CITATIONS),
    conversationId: ConversationIdSchema,
    runId: AgentRunIdSchema,
    text: z.string().min(1).max(100_000),
    usage: TokenUsageSchema,
  })
  .strict();

export type ProjectAgentRunInput = z.input<typeof ProjectAgentRunInputSchema>;
export type ProjectAgentRunResult = z.infer<typeof ProjectAgentRunResultSchema>;
