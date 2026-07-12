export const REVISION_PROPOSALS_MIGRATION_SQL = `CREATE TABLE revision_proposals (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  target_artifact_id TEXT NOT NULL,
  base_version_id TEXT NOT NULL,
  provenance_run_id TEXT NOT NULL,
  provenance_instruction_message_id TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  status TEXT NOT NULL CHECK (
    status IN ('proposed', 'ready', 'blocked', 'accepted', 'rejected', 'stale', 'superseded')
  ),
  fingerprint TEXT NOT NULL CHECK (
    length(fingerprint) = 71
    AND substr(fingerprint, 1, 7) = 'sha256:'
    AND substr(fingerprint, 8) NOT GLOB '*[^0-9a-f]*'
  ),
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, id),
  CHECK (json_extract(record_json, '$.kind') = 'revision-proposal'),
  CHECK (json_extract(record_json, '$.id') = id),
  CHECK (json_extract(record_json, '$.projectId') = project_id),
  CHECK (json_extract(record_json, '$.targetArtifactId') = target_artifact_id),
  CHECK (json_extract(record_json, '$.baseVersionId') = base_version_id),
  CHECK (json_extract(record_json, '$.provenance.runId') = provenance_run_id),
  CHECK (
    json_extract(record_json, '$.provenance.instructionMessageId')
      = provenance_instruction_message_id
  ),
  CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
  CHECK (json_extract(record_json, '$.status') = status),
  CHECK (json_extract(record_json, '$.fingerprint') = fingerprint),
  CHECK (json_extract(record_json, '$.createdAt') = created_at),
  CHECK (json_extract(record_json, '$.updatedAt') = updated_at),
  FOREIGN KEY (project_id, target_artifact_id)
    REFERENCES artifacts(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, target_artifact_id, base_version_id)
    REFERENCES artifact_versions(project_id, artifact_id, id),
  FOREIGN KEY (project_id, provenance_run_id)
    REFERENCES agent_runs(project_id, id),
  FOREIGN KEY (project_id, provenance_instruction_message_id)
    REFERENCES messages(project_id, id)
) STRICT;

CREATE INDEX revision_proposals_target_status_idx
ON revision_proposals(project_id, target_artifact_id, status, created_at, id);

UPDATE store_metadata SET schema_version = 5;
`;
