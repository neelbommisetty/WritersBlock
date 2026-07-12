export const AGENT_HISTORY_MIGRATION_SQL = `CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  status TEXT NOT NULL CHECK (status IN ('active', 'archived')),
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, id),
  CHECK (json_extract(record_json, '$.kind') = 'conversation'),
  CHECK (json_extract(record_json, '$.id') = id),
  CHECK (json_extract(record_json, '$.projectId') = project_id),
  CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
  CHECK (json_extract(record_json, '$.status') = status),
  CHECK (json_extract(record_json, '$.createdAt') = created_at),
  CHECK (json_extract(record_json, '$.updatedAt') = updated_at)
) STRICT;

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  role TEXT NOT NULL CHECK (role IN ('writer', 'assistant')),
  provenance_run_id TEXT,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  created_at TEXT NOT NULL,
  UNIQUE (project_id, id),
  CHECK (json_extract(record_json, '$.kind') = 'message'),
  CHECK (json_extract(record_json, '$.id') = id),
  CHECK (json_extract(record_json, '$.projectId') = project_id),
  CHECK (json_extract(record_json, '$.conversationId') = conversation_id),
  CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
  CHECK (json_extract(record_json, '$.role') = role),
  CHECK (json_extract(record_json, '$.provenance.runId') IS provenance_run_id),
  CHECK ((role = 'writer') = (provenance_run_id IS NULL)),
  CHECK (json_extract(record_json, '$.createdAt') = created_at),
  FOREIGN KEY (project_id, conversation_id)
    REFERENCES conversations(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, provenance_run_id)
    REFERENCES agent_runs(project_id, id)
    DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE TABLE agent_runs (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  conversation_id TEXT,
  instruction_message_id TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  status TEXT NOT NULL CHECK (
    status IN ('queued', 'running', 'cancel-requested', 'succeeded', 'failed', 'cancelled')
  ),
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT,
  UNIQUE (project_id, id),
  CHECK (json_extract(record_json, '$.kind') = 'agent-run'),
  CHECK (json_extract(record_json, '$.id') = id),
  CHECK (json_extract(record_json, '$.projectId') = project_id),
  CHECK (json_extract(record_json, '$.conversationId') IS conversation_id),
  CHECK (json_extract(record_json, '$.instructionMessageId') = instruction_message_id),
  CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
  CHECK (json_extract(record_json, '$.status') = status),
  CHECK (json_extract(record_json, '$.createdAt') = created_at),
  CHECK (json_extract(record_json, '$.updatedAt') = updated_at),
  CHECK (json_extract(record_json, '$.startedAt') IS started_at),
  CHECK (json_extract(record_json, '$.completedAt') IS completed_at),
  FOREIGN KEY (project_id, conversation_id)
    REFERENCES conversations(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, instruction_message_id)
    REFERENCES messages(project_id, id)
    DEFERRABLE INITIALLY DEFERRED
) STRICT;

CREATE INDEX conversations_project_id_idx
ON conversations(project_id, created_at, id);

CREATE INDEX messages_conversation_id_idx
ON messages(project_id, conversation_id, created_at, id);

CREATE INDEX agent_runs_conversation_id_idx
ON agent_runs(project_id, conversation_id, created_at, id);

UPDATE store_metadata SET schema_version = 4;
`;
