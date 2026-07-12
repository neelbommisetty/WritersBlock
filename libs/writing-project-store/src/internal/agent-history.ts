import type { DatabaseSync } from 'node:sqlite';

import {
  AgentRunSchema,
  ConversationSchema,
  MessageSchema,
  checkProposalBase,
  validateWritingProjectGraph,
  type AgentRun,
  type Conversation,
  type Message,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';

import type { RecordAgentExchangeCommand } from '../contracts.js';
import { ProjectStoreError } from '../errors.js';
import { advanceStoreRevision } from './store-metadata.js';
import { insertRevisionProposal } from './revision-proposals.js';
import { transaction } from './writes.js';

interface Row {
  readonly [column: string]: unknown;
}

function parseRecord<T>(value: unknown, parse: (input: unknown) => T): T {
  if (typeof value !== 'string') throw new ProjectStoreError('store-invalid');
  try {
    return parse(JSON.parse(value));
  } catch {
    throw new ProjectStoreError('store-invalid');
  }
}

export function loadConversations(database: DatabaseSync): Conversation[] {
  return (
    database
      .prepare(
        `SELECT id, project_id, schema_version, status, record_json, created_at, updated_at
       FROM conversations ORDER BY created_at, id`,
      )
      .all() as Row[]
  ).map((row) => {
    const conversation = parseRecord(row.record_json, (input) => ConversationSchema.parse(input));
    if (
      row.id !== conversation.id ||
      row.project_id !== conversation.projectId ||
      row.schema_version !== conversation.schemaVersion ||
      row.status !== conversation.status ||
      row.created_at !== conversation.createdAt ||
      row.updated_at !== conversation.updatedAt
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    return conversation;
  });
}

export function loadMessages(database: DatabaseSync): Message[] {
  return (
    database
      .prepare(
        `SELECT id, project_id, conversation_id, schema_version, role, provenance_run_id,
              record_json, created_at
       FROM messages ORDER BY created_at, id`,
      )
      .all() as Row[]
  ).map((row) => {
    const message = parseRecord(row.record_json, (input) => MessageSchema.parse(input));
    if (
      row.id !== message.id ||
      row.project_id !== message.projectId ||
      row.conversation_id !== message.conversationId ||
      row.schema_version !== message.schemaVersion ||
      row.role !== message.role ||
      row.provenance_run_id !== (message.provenance?.runId ?? null) ||
      row.created_at !== message.createdAt
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    return message;
  });
}

export function loadAgentRuns(database: DatabaseSync): AgentRun[] {
  return (
    database
      .prepare(
        `SELECT id, project_id, conversation_id, instruction_message_id, schema_version, status,
              record_json, created_at, updated_at, started_at, completed_at
       FROM agent_runs ORDER BY created_at, id`,
      )
      .all() as Row[]
  ).map((row) => {
    const run = parseRecord(row.record_json, (input) => AgentRunSchema.parse(input));
    if (
      row.id !== run.id ||
      row.project_id !== run.projectId ||
      row.conversation_id !== run.conversationId ||
      row.instruction_message_id !== run.instructionMessageId ||
      row.schema_version !== run.schemaVersion ||
      row.status !== run.status ||
      row.created_at !== run.createdAt ||
      row.updated_at !== run.updatedAt ||
      row.started_at !== run.startedAt ||
      row.completed_at !== run.completedAt
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    return run;
  });
}

function validateExchange(graph: WritingProjectGraph, command: RecordAgentExchangeCommand): void {
  const { assistantMessage, conversation, instructionMessage, revisionProposal, run } = command;
  if (
    graph.conversations.some((record) => record.id === conversation.id) ||
    conversation.status !== 'active' ||
    instructionMessage.role !== 'writer' ||
    instructionMessage.provenance !== null ||
    assistantMessage.role !== 'assistant' ||
    assistantMessage.provenance === null ||
    run.status !== 'succeeded' ||
    run.conversationId !== conversation.id ||
    run.instructionMessageId !== instructionMessage.id ||
    instructionMessage.conversationId !== conversation.id ||
    assistantMessage.conversationId !== conversation.id ||
    assistantMessage.provenance.runId !== run.id
  ) {
    throw new ProjectStoreError('write-conflict');
  }

  if (revisionProposal !== undefined) {
    const artifact = graph.artifacts.find(
      (candidate) => candidate.id === revisionProposal.targetArtifactId,
    );
    const initialProposal =
      revisionProposal.status === 'proposed' &&
      revisionProposal.revisionAttempt === 0 &&
      revisionProposal.previousProposalId === null &&
      revisionProposal.evaluationId === null &&
      revisionProposal.decisionId === null &&
      revisionProposal.supersededByProposalId === null;
    const sharedProvenance =
      JSON.stringify(revisionProposal.provenance) === JSON.stringify(assistantMessage.provenance);
    if (
      !initialProposal ||
      !sharedProvenance ||
      revisionProposal.instruction !== instructionMessage.content ||
      revisionProposal.targetRange.end <= revisionProposal.targetRange.start ||
      checkProposalBase(revisionProposal, artifact, graph.artifactVersions).kind !== 'current'
    ) {
      throw new ProjectStoreError('write-conflict');
    }
  }

  const nextGraph: WritingProjectGraph = {
    ...graph,
    conversations: [...graph.conversations, conversation],
    messages: [...graph.messages, instructionMessage, assistantMessage],
    agentRuns: [...graph.agentRuns, run],
    revisionProposals:
      revisionProposal === undefined
        ? graph.revisionProposals
        : [...graph.revisionProposals, revisionProposal],
  };
  if (!validateWritingProjectGraph(nextGraph).valid) {
    throw new ProjectStoreError('write-conflict');
  }
}

function insertConversation(database: DatabaseSync, conversation: Conversation): void {
  database
    .prepare(
      `INSERT INTO conversations
        (id, project_id, schema_version, status, record_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      conversation.id,
      conversation.projectId,
      conversation.schemaVersion,
      conversation.status,
      JSON.stringify(conversation),
      conversation.createdAt,
      conversation.updatedAt,
    );
}

function insertMessage(database: DatabaseSync, message: Message): void {
  database
    .prepare(
      `INSERT INTO messages
        (id, project_id, conversation_id, schema_version, role, provenance_run_id,
         record_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      message.id,
      message.projectId,
      message.conversationId,
      message.schemaVersion,
      message.role,
      message.provenance?.runId ?? null,
      JSON.stringify(message),
      message.createdAt,
    );
}

function insertRun(database: DatabaseSync, run: AgentRun): void {
  database
    .prepare(
      `INSERT INTO agent_runs
        (id, project_id, conversation_id, instruction_message_id, schema_version, status,
         record_json, created_at, updated_at, started_at, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      run.id,
      run.projectId,
      run.conversationId,
      run.instructionMessageId,
      run.schemaVersion,
      run.status,
      JSON.stringify(run),
      run.createdAt,
      run.updatedAt,
      run.startedAt,
      run.completedAt,
    );
}

export function recordAgentExchange(
  database: DatabaseSync,
  graph: WritingProjectGraph,
  command: RecordAgentExchangeCommand,
): void {
  validateExchange(graph, command);
  try {
    transaction(database, () => {
      insertConversation(database, command.conversation);
      insertMessage(database, command.instructionMessage);
      insertRun(database, command.run);
      insertMessage(database, command.assistantMessage);
      if (command.revisionProposal !== undefined) {
        insertRevisionProposal(database, command.revisionProposal);
      }
      advanceStoreRevision(database);
    });
  } catch (error) {
    if (error instanceof ProjectStoreError) throw error;
    throw new ProjectStoreError('store-io-failed');
  }
}
