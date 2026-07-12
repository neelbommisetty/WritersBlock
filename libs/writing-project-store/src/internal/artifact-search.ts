import type { DatabaseSync } from 'node:sqlite';

import {
  ArtifactSearchHitSchema,
  ArtifactSearchInputSchema,
  type ArtifactSearchHit,
  type ArtifactSearchInput,
} from '../contracts.js';
import { ProjectStoreError } from '../errors.js';

const DEFAULT_SEARCH_LIMIT = 10;
const LITERAL_TERM_PATTERN = /[\p{L}\p{M}\p{N}_]+/gu;

function literalMatchExpression(query: string): string | undefined {
  const terms = [...query.normalize('NFC').matchAll(LITERAL_TERM_PATTERN)].map(([term]) => term);
  if (terms.length === 0) return undefined;
  return terms.map((term) => `"${term.replaceAll('"', '""')}"`).join(' AND ');
}

export function searchProjectArtifacts(
  database: DatabaseSync,
  input: ArtifactSearchInput,
): readonly ArtifactSearchHit[] {
  const parsed = ArtifactSearchInputSchema.safeParse(input);
  if (!parsed.success) throw new ProjectStoreError('search-query-invalid');
  const expression = literalMatchExpression(parsed.data.query);
  if (expression === undefined) return [];

  try {
    return database
      .prepare(
        `SELECT artifact_search.artifact_id,
                artifacts.current_version_id
         FROM artifact_search
         JOIN artifacts
           ON artifacts.id = artifact_search.artifact_id
         WHERE artifact_search MATCH ?
           AND artifacts.lifecycle_status = 'active'
           AND (? IS NULL OR artifacts.artifact_type_key = ?)
         ORDER BY bm25(artifact_search, 0.0, 4.0, 1.0), artifact_search.artifact_id
         LIMIT ?`,
      )
      .all(
        expression,
        parsed.data.artifactTypeKey ?? null,
        parsed.data.artifactTypeKey ?? null,
        parsed.data.limit ?? DEFAULT_SEARCH_LIMIT,
      )
      .map((row) =>
        ArtifactSearchHitSchema.parse({
          artifactId: row.artifact_id,
          versionId: row.current_version_id,
        }),
      );
  } catch (error) {
    if (error instanceof ProjectStoreError) throw error;
    throw new ProjectStoreError('store-invalid');
  }
}
