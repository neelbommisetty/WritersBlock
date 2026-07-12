export const PROPOSAL_DECISIONS_MIGRATION_SQL = `CREATE TABLE decisions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  proposal_id TEXT NOT NULL,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  decision_type TEXT NOT NULL CHECK (decision_type IN ('accept-proposal', 'reject-proposal')),
  status TEXT NOT NULL CHECK (status = 'committed'),
  result_version_id TEXT,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, id),
  UNIQUE (project_id, proposal_id),
  CHECK (json_extract(record_json, '$.kind') = 'decision'),
  CHECK (json_extract(record_json, '$.id') = id),
  CHECK (json_extract(record_json, '$.projectId') = project_id),
  CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
  CHECK (json_extract(record_json, '$.decisionType') = decision_type),
  CHECK (json_extract(record_json, '$.target.type') = 'proposal'),
  CHECK (json_extract(record_json, '$.target.proposalId') = proposal_id),
  CHECK (json_extract(record_json, '$.status') = status),
  CHECK (json_extract(record_json, '$.actor.type') = 'writer'),
  CHECK (json_extract(record_json, '$.resultVersionId') IS result_version_id),
  CHECK (json_extract(record_json, '$.createdAt') = created_at),
  CHECK (json_extract(record_json, '$.updatedAt') = updated_at),
  CHECK ((decision_type = 'accept-proposal') = (result_version_id IS NOT NULL)),
  FOREIGN KEY (project_id, proposal_id)
    REFERENCES revision_proposals(project_id, id) ON DELETE CASCADE
) STRICT;

CREATE INDEX decisions_project_created_idx
ON decisions(project_id, created_at, id);

ALTER TABLE write_intents
ADD COLUMN proposal_decision_json TEXT
  CHECK (proposal_decision_json IS NULL OR json_valid(proposal_decision_json));

UPDATE store_metadata SET schema_version = 6;
`;
