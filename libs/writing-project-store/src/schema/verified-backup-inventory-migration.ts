export const VERIFIED_BACKUP_INVENTORY_MIGRATION_SQL = `DROP INDEX backup_snapshots_project_id_idx;

DROP TABLE backup_snapshots;

CREATE TABLE backup_snapshots (
  id TEXT PRIMARY KEY CHECK (
    length(id) = 32
    AND id NOT GLOB '*[^0-9a-f]*'
  ),
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  backup_sequence INTEGER NOT NULL UNIQUE,
  schema_version INTEGER NOT NULL CHECK (schema_version > 0),
  store_revision INTEGER NOT NULL CHECK (store_revision >= 0),
  byte_size INTEGER NOT NULL CHECK (byte_size > 0),
  sha256 TEXT NOT NULL CHECK (
    length(sha256) = 64
    AND sha256 NOT GLOB '*[^0-9a-f]*'
  ),
  created_at TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  UNIQUE (project_id, id)
) STRICT;

CREATE INDEX backup_snapshots_project_id_idx
ON backup_snapshots(project_id, created_at DESC, id DESC);

UPDATE store_metadata SET schema_version = 3;
`;
