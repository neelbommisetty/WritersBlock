export const STORE_REVISION_MIGRATION_SQL = `ALTER TABLE store_metadata
ADD COLUMN store_revision INTEGER NOT NULL DEFAULT 0 CHECK (store_revision >= 0);

UPDATE store_metadata SET schema_version = 2;
`;
