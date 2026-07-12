import type { DatabaseSync } from 'node:sqlite';

import { DecisionSchema, type Decision } from '@writers-block/writing-project-domain';

import { ProjectStoreError } from '../errors.js';

interface Row {
  readonly [column: string]: unknown;
}

function parseDecision(value: unknown): Decision {
  if (typeof value !== 'string') throw new ProjectStoreError('store-invalid');
  try {
    return DecisionSchema.parse(JSON.parse(value));
  } catch {
    throw new ProjectStoreError('store-invalid');
  }
}

export function loadDecisions(database: DatabaseSync): Decision[] {
  return (
    database
      .prepare(
        `SELECT id, project_id, proposal_id, schema_version, decision_type, status,
                result_version_id, record_json, created_at, updated_at
         FROM decisions ORDER BY created_at, id`,
      )
      .all() as Row[]
  ).map((row) => {
    const decision = parseDecision(row.record_json);
    if (
      decision.target.type !== 'proposal' ||
      row.id !== decision.id ||
      row.project_id !== decision.projectId ||
      row.proposal_id !== decision.target.proposalId ||
      row.schema_version !== decision.schemaVersion ||
      row.decision_type !== decision.decisionType ||
      row.status !== decision.status ||
      row.result_version_id !== decision.resultVersionId ||
      row.created_at !== decision.createdAt ||
      row.updated_at !== decision.updatedAt
    ) {
      throw new ProjectStoreError('store-invalid');
    }
    return decision;
  });
}

export function insertDecision(database: DatabaseSync, decision: Decision): void {
  if (decision.target.type !== 'proposal' || decision.status !== 'committed') {
    throw new ProjectStoreError('write-conflict');
  }
  database
    .prepare(
      `INSERT INTO decisions
        (id, project_id, proposal_id, schema_version, decision_type, status, result_version_id,
         record_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      decision.id,
      decision.projectId,
      decision.target.proposalId,
      decision.schemaVersion,
      decision.decisionType,
      decision.status,
      decision.resultVersionId,
      JSON.stringify(decision),
      decision.createdAt,
      decision.updatedAt,
    );
}
