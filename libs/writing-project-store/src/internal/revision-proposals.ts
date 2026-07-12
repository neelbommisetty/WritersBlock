import type { DatabaseSync } from 'node:sqlite';

import {
  RevisionProposalSchema,
  transitionRevisionProposal,
  type Artifact,
  type RevisionProposal,
  type Timestamp,
} from '@writers-block/writing-project-domain';

import { ProjectStoreError } from '../errors.js';

interface Row {
  readonly [column: string]: unknown;
}

function parseProposal(value: unknown): RevisionProposal {
  if (typeof value !== 'string') throw new ProjectStoreError('store-invalid');
  try {
    return RevisionProposalSchema.parse(JSON.parse(value));
  } catch {
    throw new ProjectStoreError('store-invalid');
  }
}

export function loadRevisionProposals(database: DatabaseSync): RevisionProposal[] {
  return (
    database
      .prepare(
        `SELECT id, project_id, target_artifact_id, base_version_id, provenance_run_id,
                provenance_instruction_message_id, schema_version, status, fingerprint,
                record_json, created_at, updated_at
         FROM revision_proposals ORDER BY created_at, id`,
      )
      .all() as Row[]
  ).map((row) => {
    const proposal = parseProposal(row.record_json);
    if (
      row.id !== proposal.id ||
      row.project_id !== proposal.projectId ||
      row.target_artifact_id !== proposal.targetArtifactId ||
      row.base_version_id !== proposal.baseVersionId ||
      row.provenance_run_id !== proposal.provenance.runId ||
      row.provenance_instruction_message_id !== proposal.provenance.instructionMessageId ||
      row.schema_version !== proposal.schemaVersion ||
      row.status !== proposal.status ||
      row.fingerprint !== proposal.fingerprint ||
      row.created_at !== proposal.createdAt ||
      row.updated_at !== proposal.updatedAt
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    return proposal;
  });
}

export function insertRevisionProposal(database: DatabaseSync, proposal: RevisionProposal): void {
  database
    .prepare(
      `INSERT INTO revision_proposals
        (id, project_id, target_artifact_id, base_version_id, provenance_run_id,
         provenance_instruction_message_id, schema_version, status, fingerprint, record_json,
         created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      proposal.id,
      proposal.projectId,
      proposal.targetArtifactId,
      proposal.baseVersionId,
      proposal.provenance.runId,
      proposal.provenance.instructionMessageId,
      proposal.schemaVersion,
      proposal.status,
      proposal.fingerprint,
      JSON.stringify(proposal),
      proposal.createdAt,
      proposal.updatedAt,
    );
}

export function updateRevisionProposal(
  database: DatabaseSync,
  before: RevisionProposal,
  after: RevisionProposal,
): void {
  const result = database
    .prepare(
      `UPDATE revision_proposals
       SET status = ?, record_json = ?, updated_at = ?
       WHERE id = ? AND project_id = ? AND status = ?`,
    )
    .run(
      after.status,
      JSON.stringify(after),
      after.updatedAt,
      before.id,
      before.projectId,
      before.status,
    );
  if (result.changes !== 1) throw new ProjectStoreError('write-conflict');
}

/** Marks every still-actionable proposal against an older base as durably stale. */
export function markRevisionProposalsStale(
  database: DatabaseSync,
  artifact: Pick<Artifact, 'id' | 'projectId' | 'currentVersionId'>,
  at: Timestamp,
): void {
  const rows = database
    .prepare(
      `SELECT record_json FROM revision_proposals
       WHERE project_id = ? AND target_artifact_id = ? AND base_version_id <> ?
         AND status IN ('proposed', 'ready', 'blocked')
       ORDER BY created_at, id`,
    )
    .all(artifact.projectId, artifact.id, artifact.currentVersionId) as Row[];

  for (const row of rows) {
    const before = parseProposal(row.record_json);
    const staleAt = Date.parse(at) >= Date.parse(before.updatedAt) ? at : before.updatedAt;
    const after = transitionRevisionProposal(before, 'stale', staleAt);
    updateRevisionProposal(database, before, after);
  }
}
