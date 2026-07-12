import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import {
  AgentRunSchema,
  ConversationSchema,
  createAgentRunId,
  createConversationId,
  createMessageId,
  createProjectId,
  MessageSchema,
  ProjectSchema,
  TimestampSchema,
  type Project,
  type WritingProjectGraph,
} from '@writers-block/writing-project-domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { RecordAgentExchangeCommand } from '../src/contracts.js';
import { recordAgentExchange } from '../src/internal/agent-history.js';
import { verifyProjectDatabaseReadOnly } from '../src/internal/database-verification.js';
import { createProjectManifest } from '../src/manifest.js';
import { migrateProjectDatabase } from '../src/migrations/apply.js';
import { createWritingProjectStore, openWritingProjectStore } from '../src/index.js';

const directories: string[] = [];
const databases: DatabaseSync[] = [];
const CREATED_AT = TimestampSchema.parse('2026-07-12T12:00:00.000Z');
const STARTED_AT = TimestampSchema.parse('2026-07-12T12:00:01.000Z');
const COMPLETED_AT = TimestampSchema.parse('2026-07-12T12:00:02.000Z');

function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'writersblock-agent-history-'));
  directories.push(directory);
  return directory;
}

function project(): Project {
  return ProjectSchema.parse({
    schemaVersion: 1,
    kind: 'project',
    id: createProjectId(),
    name: 'Agent history novel',
    description: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  });
}

function exchange(value: Project): RecordAgentExchangeCommand {
  const conversationId = createConversationId();
  const instructionMessageId = createMessageId();
  const runId = createAgentRunId();
  const workflow = { key: 'ask', version: '1' } as const;
  const model = { provider: 'openai', model: 'gpt-5-mini' } as const;
  const conversation = ConversationSchema.parse({
    schemaVersion: 1,
    kind: 'conversation',
    id: conversationId,
    projectId: value.id,
    title: 'Harbor question',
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
    content: 'Where is the harbor established?',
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
    startedAt: STARTED_AT,
    completedAt: COMPLETED_AT,
  });
  const assistantMessage = MessageSchema.parse({
    schemaVersion: 1,
    kind: 'message',
    id: createMessageId(),
    projectId: value.id,
    conversationId,
    role: 'assistant',
    content: 'The current project sources do not establish that yet.',
    citations: [],
    provenance: {
      runId,
      instructionMessageId,
      sources: [],
      model,
      workflow,
    },
    createdAt: COMPLETED_AT,
  });
  return { conversation, instructionMessage, run, assistantMessage };
}

function emptyGraph(value: Project): WritingProjectGraph {
  return {
    project: value,
    artifacts: [],
    artifactVersions: [],
    artifactRelations: [],
    conversations: [],
    messages: [],
    agentRuns: [],
    toolActivities: [],
    revisionProposals: [],
    decisions: [],
    projectMemories: [],
    evaluations: [],
  };
}

function initializedDatabase(value: Project): DatabaseSync {
  const database = new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
  databases.push(database);
  migrateProjectDatabase(database, CREATED_AT);
  database.exec('BEGIN IMMEDIATE');
  database
    .prepare('INSERT INTO projects VALUES (?, ?, ?, ?, ?, ?)')
    .run(1, value.id, value.schemaVersion, JSON.stringify(value), value.createdAt, value.updatedAt);
  database
    .prepare(
      `INSERT INTO store_metadata
        (slot, format, schema_version, project_id, created_at, store_revision)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(1, 'writersblock-project-store', 4, value.id, value.createdAt, 0);
  database.exec('COMMIT');
  return database;
}

afterEach(() => {
  while (databases.length > 0) databases.pop()?.close();
  while (directories.length > 0) rmSync(directories.pop()!, { force: true, recursive: true });
});

describe('successful agent exchange persistence', () => {
  it('atomically records and reopens the conversation, messages, and succeeded run', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const command = exchange(value);
    const created = createWritingProjectStore({ projectDirectory: directory, project: value });

    await created.recordAgentExchange(command);

    expect(created.storeRevision).toBe(1);
    expect(created.readGraph()).toMatchObject({
      conversations: [command.conversation],
      messages: [command.instructionMessage, command.assistantMessage],
      agentRuns: [command.run],
    });
    created.close();

    const reopened = openWritingProjectStore({ projectDirectory: directory });
    expect(reopened.storeRevision).toBe(1);
    expect(reopened.readGraph()).toMatchObject({
      conversations: [command.conversation],
      messages: [command.instructionMessage, command.assistantMessage],
      agentRuns: [command.run],
    });
    reopened.close();
  });

  it('rejects mismatched provenance without writing partial history', async () => {
    const directory = temporaryDirectory();
    const value = project();
    const command = exchange(value);
    const invalid = {
      ...command,
      assistantMessage: MessageSchema.parse({
        ...command.assistantMessage,
        provenance: {
          ...command.assistantMessage.provenance,
          runId: createAgentRunId(),
        },
      }),
    };
    const store = createWritingProjectStore({ projectDirectory: directory, project: value });

    await expect(store.recordAgentExchange(invalid)).rejects.toMatchObject({
      code: 'write-conflict',
    });
    expect(store.storeRevision).toBe(0);
    expect(store.readGraph()).toMatchObject({ conversations: [], messages: [], agentRuns: [] });
    store.close();
  });

  it('rolls back every row and the revision when the assistant insert fails', () => {
    const value = project();
    const database = initializedDatabase(value);
    database.exec(`CREATE TRIGGER reject_assistant_message
      BEFORE INSERT ON messages
      WHEN NEW.role = 'assistant'
      BEGIN
        SELECT RAISE(ABORT, 'assistant-blocked');
      END;`);

    expect(() => recordAgentExchange(database, emptyGraph(value), exchange(value))).toThrowError(
      expect.objectContaining({ code: 'store-io-failed' }),
    );
    for (const table of ['conversations', 'messages', 'agent_runs'] as const) {
      expect(database.prepare(`SELECT count(*) AS count FROM ${table}`).get()?.count).toBe(0);
    }
    expect(
      database.prepare('SELECT store_revision FROM store_metadata WHERE slot = 1').get(),
    ).toEqual({ store_revision: 0 });
  });

  it('fails read-only verification when indexed columns diverge from durable JSON', () => {
    const value = project();
    const database = initializedDatabase(value);
    recordAgentExchange(database, emptyGraph(value), exchange(value));
    database.exec('PRAGMA ignore_check_constraints = ON');
    database.prepare("UPDATE conversations SET status = 'archived'").run();
    database.exec('PRAGMA ignore_check_constraints = OFF');

    expect(() =>
      verifyProjectDatabaseReadOnly(database, createProjectManifest(value)),
    ).toThrowError(expect.objectContaining({ code: 'store-corrupt' }));
  });
});
