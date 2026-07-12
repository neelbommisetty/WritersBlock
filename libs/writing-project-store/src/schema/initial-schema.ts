const artifactPathCheck = (column: string): string => `
    length(${column}) BETWEEN 1 AND 1024
    AND ${column} NOT LIKE '/%'
    AND ${column} NOT GLOB '[A-Za-z]:*'
    AND instr(${column}, '\\') = 0
    AND instr(${column}, char(0)) = 0
    AND ('/' || ${column} || '/') NOT LIKE '%/../%'
    AND ('/' || ${column} || '/') NOT LIKE '%/./%'
    AND ${column} NOT LIKE '%//%'
    AND lower(${column}) LIKE '%.md'
    AND lower(${column}) NOT LIKE '.writersblock/%'
  `;

export const INITIAL_SCHEMA_STATEMENTS = [
  'PRAGMA application_id = 1463962699;',
  `CREATE TABLE store_migrations (
    sequence INTEGER PRIMARY KEY CHECK (sequence > 0),
    id TEXT NOT NULL UNIQUE,
    checksum TEXT NOT NULL CHECK (
      length(checksum) = 71
      AND substr(checksum, 1, 7) = 'sha256:'
      AND substr(checksum, 8) NOT GLOB '*[^0-9a-f]*'
    ),
    store_schema_version INTEGER NOT NULL CHECK (store_schema_version > 0),
    applied_at TEXT NOT NULL
  ) STRICT;`,
  `CREATE TABLE store_metadata (
    slot INTEGER PRIMARY KEY CHECK (slot = 1),
    format TEXT NOT NULL CHECK (format = 'writersblock-project-store'),
    schema_version INTEGER NOT NULL CHECK (schema_version > 0),
    project_id TEXT NOT NULL UNIQUE REFERENCES projects(id) DEFERRABLE INITIALLY DEFERRED,
    created_at TEXT NOT NULL
  ) STRICT;`,
  `CREATE TABLE projects (
    slot INTEGER PRIMARY KEY CHECK (slot = 1),
    id TEXT NOT NULL UNIQUE,
    schema_version INTEGER NOT NULL CHECK (schema_version = 1),
    record_json TEXT NOT NULL CHECK (json_valid(record_json)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    CHECK (json_extract(record_json, '$.kind') = 'project'),
    CHECK (json_extract(record_json, '$.id') = id),
    CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
    CHECK (json_extract(record_json, '$.createdAt') = created_at),
    CHECK (json_extract(record_json, '$.updatedAt') = updated_at)
  ) STRICT;`,
  `CREATE TABLE artifacts (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    schema_version INTEGER NOT NULL CHECK (schema_version = 1),
    artifact_type_key TEXT NOT NULL,
    relative_path TEXT NOT NULL CHECK (${artifactPathCheck('relative_path')}),
    relative_path_key TEXT NOT NULL CHECK (
      length(relative_path_key) > 0
      AND (relative_path_key = lower(relative_path) OR relative_path GLOB '*[^ -~]*')
    ),
    current_version_id TEXT NOT NULL,
    canonical_status TEXT NOT NULL CHECK (canonical_status IN ('canonical', 'non-canonical')),
    lifecycle_status TEXT NOT NULL CHECK (lifecycle_status IN ('active', 'archived')),
    record_json TEXT NOT NULL CHECK (json_valid(record_json)),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (project_id, id),
    UNIQUE (project_id, relative_path_key),
    CHECK (json_extract(record_json, '$.kind') = 'artifact'),
    CHECK (json_extract(record_json, '$.id') = id),
    CHECK (json_extract(record_json, '$.projectId') = project_id),
    CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
    CHECK (json_extract(record_json, '$.artifactType.key') = artifact_type_key),
    CHECK (json_extract(record_json, '$.relativePath') = relative_path),
    CHECK (json_extract(record_json, '$.currentVersionId') = current_version_id),
    CHECK (json_extract(record_json, '$.canonicalStatus') = canonical_status),
    CHECK (json_extract(record_json, '$.lifecycleStatus') = lifecycle_status),
    CHECK (json_extract(record_json, '$.createdAt') = created_at),
    CHECK (json_extract(record_json, '$.updatedAt') = updated_at),
    FOREIGN KEY (project_id, id, current_version_id)
      REFERENCES artifact_versions(project_id, artifact_id, id)
      DEFERRABLE INITIALLY DEFERRED
  ) STRICT;`,
  `CREATE TABLE artifact_versions (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    artifact_id TEXT NOT NULL,
    schema_version INTEGER NOT NULL CHECK (schema_version = 1),
    ordinal INTEGER NOT NULL CHECK (ordinal > 0),
    parent_version_id TEXT,
    content_hash TEXT NOT NULL CHECK (
      length(content_hash) = 71
      AND substr(content_hash, 1, 7) = 'sha256:'
      AND substr(content_hash, 8) NOT GLOB '*[^0-9a-f]*'
    ),
    origin_type TEXT NOT NULL,
    record_json TEXT NOT NULL CHECK (json_valid(record_json)),
    created_at TEXT NOT NULL,
    UNIQUE (project_id, artifact_id, id),
    UNIQUE (artifact_id, ordinal),
    CHECK (json_extract(record_json, '$.kind') = 'artifact-version'),
    CHECK (json_extract(record_json, '$.id') = id),
    CHECK (json_extract(record_json, '$.projectId') = project_id),
    CHECK (json_extract(record_json, '$.artifactId') = artifact_id),
    CHECK (json_extract(record_json, '$.schemaVersion') = schema_version),
    CHECK (json_extract(record_json, '$.ordinal') = ordinal),
    CHECK (json_extract(record_json, '$.parentVersionId') IS parent_version_id),
    CHECK (json_extract(record_json, '$.contentHash') = content_hash),
    CHECK (json_extract(record_json, '$.origin.type') = origin_type),
    CHECK (json_extract(record_json, '$.createdAt') = created_at),
    FOREIGN KEY (project_id, artifact_id)
      REFERENCES artifacts(project_id, id) ON DELETE CASCADE
      DEFERRABLE INITIALLY DEFERRED,
    FOREIGN KEY (project_id, artifact_id, parent_version_id)
      REFERENCES artifact_versions(project_id, artifact_id, id)
      DEFERRABLE INITIALLY DEFERRED
  ) STRICT;`,
  `CREATE TABLE artifact_file_states (
    artifact_id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('present', 'missing')),
    changed_at TEXT NOT NULL,
    FOREIGN KEY (project_id, artifact_id)
      REFERENCES artifacts(project_id, id) ON DELETE CASCADE
  ) STRICT;`,
  `CREATE TABLE write_intents (
    id TEXT PRIMARY KEY,
    write_slot INTEGER NOT NULL UNIQUE CHECK (write_slot = 1),
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    artifact_id TEXT NOT NULL,
    operation TEXT NOT NULL CHECK (operation IN ('create-artifact', 'commit-version')),
    base_version_id TEXT,
    next_version_id TEXT NOT NULL,
    target_relative_path TEXT NOT NULL CHECK (${artifactPathCheck('target_relative_path')}),
    target_relative_path_key TEXT NOT NULL CHECK (
      length(target_relative_path_key) > 0
      AND (
        target_relative_path_key = lower(target_relative_path)
        OR target_relative_path GLOB '*[^ -~]*'
      )
    ),
    staged_relative_path TEXT NOT NULL CHECK (
      staged_relative_path LIKE '.writersblock/staging/_%'
      AND instr(staged_relative_path, '\\') = 0
      AND instr(staged_relative_path, char(0)) = 0
      AND ('/' || staged_relative_path || '/') NOT LIKE '%/../%'
      AND ('/' || staged_relative_path || '/') NOT LIKE '%/./%'
      AND staged_relative_path NOT LIKE '%//%'
    ),
    expected_content_hash TEXT NOT NULL CHECK (
      length(expected_content_hash) = 71
      AND substr(expected_content_hash, 1, 7) = 'sha256:'
      AND substr(expected_content_hash, 8) NOT GLOB '*[^0-9a-f]*'
    ),
    next_artifact_json TEXT NOT NULL CHECK (json_valid(next_artifact_json)),
    next_version_json TEXT NOT NULL CHECK (json_valid(next_version_json)),
    state TEXT NOT NULL CHECK (state IN ('staged', 'promoted')),
    created_at TEXT NOT NULL,
    CHECK ((operation = 'create-artifact') = (base_version_id IS NULL)),
    CHECK (json_extract(next_artifact_json, '$.kind') = 'artifact'),
    CHECK (json_extract(next_artifact_json, '$.id') = artifact_id),
    CHECK (json_extract(next_artifact_json, '$.projectId') = project_id),
    CHECK (json_extract(next_artifact_json, '$.relativePath') = target_relative_path),
    CHECK (json_extract(next_artifact_json, '$.currentVersionId') = next_version_id),
    CHECK (json_extract(next_version_json, '$.kind') = 'artifact-version'),
    CHECK (json_extract(next_version_json, '$.id') = next_version_id),
    CHECK (json_extract(next_version_json, '$.projectId') = project_id),
    CHECK (json_extract(next_version_json, '$.artifactId') = artifact_id),
    CHECK (json_extract(next_version_json, '$.parentVersionId') IS base_version_id),
    CHECK (json_extract(next_version_json, '$.contentHash') = expected_content_hash),
    FOREIGN KEY (project_id, artifact_id, base_version_id)
      REFERENCES artifact_versions(project_id, artifact_id, id)
  ) STRICT;`,
  `CREATE VIRTUAL TABLE artifact_search USING fts5(
    artifact_id UNINDEXED,
    title,
    content,
    tokenize = 'unicode61'
  );`,
  `CREATE TABLE backup_snapshots (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    relative_path TEXT NOT NULL UNIQUE CHECK (
      relative_path LIKE '.writersblock/backups/_%'
      AND instr(relative_path, '\\') = 0
      AND instr(relative_path, char(0)) = 0
      AND ('/' || relative_path || '/') NOT LIKE '%/../%'
      AND ('/' || relative_path || '/') NOT LIKE '%/./%'
      AND relative_path NOT LIKE '%//%'
    ),
    relative_path_key TEXT NOT NULL UNIQUE CHECK (relative_path_key = lower(relative_path)),
    store_schema_version INTEGER NOT NULL CHECK (store_schema_version > 0),
    checksum TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'verified', 'invalid')),
    created_at TEXT NOT NULL,
    verified_at TEXT
  ) STRICT;`,
  'CREATE INDEX artifacts_project_id_idx ON artifacts(project_id);',
  'CREATE INDEX artifact_file_states_project_id_idx ON artifact_file_states(project_id);',
  'CREATE INDEX artifact_versions_artifact_id_idx ON artifact_versions(artifact_id, ordinal);',
  'CREATE INDEX write_intents_project_id_idx ON write_intents(project_id);',
  'CREATE INDEX backup_snapshots_project_id_idx ON backup_snapshots(project_id, created_at);',
] as const;

export const INITIAL_SCHEMA_SQL = `${INITIAL_SCHEMA_STATEMENTS.join('\n\n')}\n`;
