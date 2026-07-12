export const VERSION_DECISIONS_MIGRATION_SQL = `DROP INDEX decisions_project_created_idx;

ALTER TABLE decisions RENAME TO proposal_decisions_v6;

CREATE TABLE decisions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  proposal_id TEXT,
  target_artifact_id TEXT,
  source_version_id TEXT,
  schema_version INTEGER NOT NULL CHECK (schema_version = 1),
  decision_type TEXT NOT NULL CHECK (
    decision_type IN ('accept-proposal', 'reject-proposal', 'restore-version', 'undo-version')
  ),
  status TEXT NOT NULL CHECK (status = 'committed'),
  result_version_id TEXT,
  record_json TEXT NOT NULL CHECK (json_valid(record_json)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (project_id, id),
  CHECK (json_extract(record_json, '$.kind') = 'decision'),
  CHECK (json_extract(record_json, '$.id') = id),
  CHECK (json_extract(record_json, '$.projectId') = project_id),
  CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
  CHECK (json_extract(record_json, '$.decisionType') = decision_type),
  CHECK (json_extract(record_json, '$.status') = status),
  CHECK (json_extract(record_json, '$.actor.type') = 'writer'),
  CHECK (json_extract(record_json, '$.resultVersionId') IS result_version_id),
  CHECK (json_extract(record_json, '$.createdAt') = created_at),
  CHECK (json_extract(record_json, '$.updatedAt') = updated_at),
  CHECK (
    (decision_type IN ('accept-proposal', 'reject-proposal'))
      = (proposal_id IS NOT NULL)
  ),
  CHECK (
    (decision_type IN ('restore-version', 'undo-version'))
      = (target_artifact_id IS NOT NULL AND source_version_id IS NOT NULL)
  ),
  CHECK (
    proposal_id IS NULL
      OR (
        target_artifact_id IS NULL
        AND source_version_id IS NULL
        AND json_extract(record_json, '$.target.type') = 'proposal'
        AND json_extract(record_json, '$.target.proposalId') = proposal_id
      )
  ),
  CHECK (
    target_artifact_id IS NULL
      OR (
        proposal_id IS NULL
        AND json_extract(record_json, '$.target.type') = 'artifact-version'
        AND json_extract(record_json, '$.target.artifactId') = target_artifact_id
        AND json_extract(record_json, '$.target.sourceVersionId') = source_version_id
      )
  ),
  CHECK (
    (decision_type IN ('accept-proposal', 'restore-version', 'undo-version'))
      = (result_version_id IS NOT NULL)
  ),
  FOREIGN KEY (project_id, proposal_id)
    REFERENCES revision_proposals(project_id, id) ON DELETE CASCADE,
  FOREIGN KEY (project_id, target_artifact_id, source_version_id)
    REFERENCES artifact_versions(project_id, artifact_id, id)
) STRICT;

INSERT INTO decisions
  (id, project_id, proposal_id, target_artifact_id, source_version_id, schema_version,
   decision_type, status, result_version_id, record_json, created_at, updated_at)
SELECT id, project_id, proposal_id, NULL, NULL, schema_version, decision_type, status,
       result_version_id, record_json, created_at, updated_at
FROM proposal_decisions_v6;

DROP TABLE proposal_decisions_v6;

CREATE UNIQUE INDEX decisions_one_proposal_decision_idx
ON decisions(project_id, proposal_id)
WHERE proposal_id IS NOT NULL;

CREATE INDEX decisions_project_created_idx
ON decisions(project_id, created_at, id);

ALTER TABLE write_intents
ADD COLUMN version_decision_json TEXT
  CHECK (version_decision_json IS NULL OR json_valid(version_decision_json));

UPDATE store_metadata SET schema_version = 7;
`;
