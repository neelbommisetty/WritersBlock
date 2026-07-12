export type ProjectStoreErrorCode =
  | 'project-already-exists'
  | 'project-not-found'
  | 'project-path-invalid'
  | 'search-query-invalid'
  | 'reconciliation-required'
  | 'store-busy'
  | 'store-closed'
  | 'store-corrupt'
  | 'store-invalid'
  | 'store-io-failed'
  | 'store-locked'
  | 'store-recovery-required'
  | 'store-version-newer'
  | 'write-conflict';

export class ProjectStoreError extends Error {
  constructor(readonly code: ProjectStoreErrorCode) {
    super(code);
    this.name = 'ProjectStoreError';
  }
}
