import { v7 as uuidv7 } from 'uuid';
import { z } from 'zod';

const UUID_V7_SOURCE = '[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';

function prefixedUuidV7<TBrand extends PropertyKey>(prefix: string) {
  return z
    .string()
    .regex(new RegExp(`^${prefix}_${UUID_V7_SOURCE}$`), `Expected a ${prefix}-prefixed UUIDv7`)
    .brand<TBrand>();
}

export const ProjectIdSchema = prefixedUuidV7<'ProjectId'>('project');
export type ProjectId = z.infer<typeof ProjectIdSchema>;

export const ArtifactIdSchema = prefixedUuidV7<'ArtifactId'>('artifact');
export type ArtifactId = z.infer<typeof ArtifactIdSchema>;

export const ArtifactRelationIdSchema = prefixedUuidV7<'ArtifactRelationId'>('artifactRelation');
export type ArtifactRelationId = z.infer<typeof ArtifactRelationIdSchema>;

export const ArtifactVersionIdSchema = prefixedUuidV7<'ArtifactVersionId'>('artifactVersion');
export type ArtifactVersionId = z.infer<typeof ArtifactVersionIdSchema>;

export const ConversationIdSchema = prefixedUuidV7<'ConversationId'>('conversation');
export type ConversationId = z.infer<typeof ConversationIdSchema>;

export const MessageIdSchema = prefixedUuidV7<'MessageId'>('message');
export type MessageId = z.infer<typeof MessageIdSchema>;

export const AgentRunIdSchema = prefixedUuidV7<'AgentRunId'>('agentRun');
export type AgentRunId = z.infer<typeof AgentRunIdSchema>;

export const ToolActivityIdSchema = prefixedUuidV7<'ToolActivityId'>('toolActivity');
export type ToolActivityId = z.infer<typeof ToolActivityIdSchema>;

export const RevisionProposalIdSchema = prefixedUuidV7<'RevisionProposalId'>('revisionProposal');
export type RevisionProposalId = z.infer<typeof RevisionProposalIdSchema>;

export const RevisionHunkIdSchema = prefixedUuidV7<'RevisionHunkId'>('revisionHunk');
export type RevisionHunkId = z.infer<typeof RevisionHunkIdSchema>;

export const DecisionIdSchema = prefixedUuidV7<'DecisionId'>('decision');
export type DecisionId = z.infer<typeof DecisionIdSchema>;

export const ProjectMemoryIdSchema = prefixedUuidV7<'ProjectMemoryId'>('projectMemory');
export type ProjectMemoryId = z.infer<typeof ProjectMemoryIdSchema>;

export const EvaluationIdSchema = prefixedUuidV7<'EvaluationId'>('evaluation');
export type EvaluationId = z.infer<typeof EvaluationIdSchema>;

function createId<TSchema extends z.ZodType>(schema: TSchema, prefix: string): z.output<TSchema> {
  return schema.parse(`${prefix}_${uuidv7()}`) as z.output<TSchema>;
}

export const createProjectId = (): ProjectId => createId(ProjectIdSchema, 'project');
export const createArtifactId = (): ArtifactId => createId(ArtifactIdSchema, 'artifact');
export const createArtifactRelationId = (): ArtifactRelationId =>
  createId(ArtifactRelationIdSchema, 'artifactRelation');
export const createArtifactVersionId = (): ArtifactVersionId =>
  createId(ArtifactVersionIdSchema, 'artifactVersion');
export const createConversationId = (): ConversationId =>
  createId(ConversationIdSchema, 'conversation');
export const createMessageId = (): MessageId => createId(MessageIdSchema, 'message');
export const createAgentRunId = (): AgentRunId => createId(AgentRunIdSchema, 'agentRun');
export const createToolActivityId = (): ToolActivityId =>
  createId(ToolActivityIdSchema, 'toolActivity');
export const createRevisionProposalId = (): RevisionProposalId =>
  createId(RevisionProposalIdSchema, 'revisionProposal');
export const createRevisionHunkId = (): RevisionHunkId =>
  createId(RevisionHunkIdSchema, 'revisionHunk');
export const createDecisionId = (): DecisionId => createId(DecisionIdSchema, 'decision');
export const createProjectMemoryId = (): ProjectMemoryId =>
  createId(ProjectMemoryIdSchema, 'projectMemory');
export const createEvaluationId = (): EvaluationId => createId(EvaluationIdSchema, 'evaluation');
