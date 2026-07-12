import type { DesktopApi } from '../../contracts/desktop-api.js';
import type { OnboardingError } from '../../contracts/project-onboarding.js';
import type {
  ImportCorrectionPatch,
  ImportCorrection,
  OnboardingAction,
  OnboardingOperationKind,
  OnboardingState,
} from './onboarding-state.js';

type OnboardingApi = Pick<
  DesktopApi,
  | 'cancelImport'
  | 'confirmImport'
  | 'createProject'
  | 'openProject'
  | 'openRecentProject'
  | 'previewImport'
  | 'selectDirectory'
>;

export interface ConfirmProjectImportInput {
  readonly destinationName: string;
  readonly projectDescription: string | null;
  readonly projectName: string;
}

export interface CreateWriterProjectInput {
  readonly description: string | null;
  readonly name: string;
}

export interface OnboardingController {
  beginImport(): Promise<void>;
  cancelImport(): Promise<void>;
  confirmImport(input: ConfirmProjectImportInput): Promise<void>;
  createProject(input: CreateWriterProjectInput): Promise<void>;
  dismissFlow(): void;
  dismissFailure(): void;
  moveImportItem(id: ImportCorrection['id'], toIndex: number): void;
  openProject(): Promise<void>;
  selectCreateDirectory(): Promise<void>;
  selectImportDestination(): Promise<void>;
  start(): () => void;
  updateImportItem(id: ImportCorrection['id'], patch: ImportCorrectionPatch): void;
}

export interface OnboardingControllerDependencies {
  readonly api: OnboardingApi;
  readonly createRequestId?: () => string;
  readonly dispatch: (action: OnboardingAction) => void;
  readonly getState: () => OnboardingState;
}

function boundedFailure(error: OnboardingError): {
  readonly code: OnboardingError['code'];
  readonly recoveryAction: OnboardingError['recoveryAction'];
} {
  return { code: error.code, recoveryAction: error.recoveryAction };
}

export function createOnboardingController({
  api,
  createRequestId = () => globalThis.crypto.randomUUID(),
  dispatch,
  getState,
}: OnboardingControllerDependencies): OnboardingController {
  let nextToken = 0;
  let generation = 0;
  let recentAttempt: {
    readonly operation: { readonly requestId: string; readonly token: number };
    readonly promise: ReturnType<OnboardingApi['openRecentProject']>;
  } | null = null;

  const begin = (
    kind: OnboardingOperationKind,
    requestId = createRequestId(),
    targetConfirmRequestId?: string,
    targetConfirmToken?: number,
  ): { readonly requestId: string; readonly token: number } => {
    nextToken += 1;
    const token = nextToken;
    dispatch({
      kind,
      requestId,
      ...(targetConfirmRequestId === undefined ? {} : { targetConfirmRequestId }),
      ...(targetConfirmToken === undefined ? {} : { targetConfirmToken }),
      token,
      type: 'onboarding-operation-started',
    });
    return { requestId, token };
  };

  const fail = (error: OnboardingError, requestId: string, token: number): void => {
    dispatch({
      failure: boundedFailure(error),
      requestId,
      token,
      type: 'onboarding-operation-failed',
    });
  };

  const failUnexpected = (requestId: string, token: number): void => {
    dispatch({
      failure: { code: 'INTERNAL_ERROR', recoveryAction: 'retry' },
      requestId,
      token,
      type: 'onboarding-operation-failed',
    });
  };

  const select = async (
    purpose: 'create' | 'import' | 'import-destination' | 'open',
    kind: OnboardingOperationKind,
  ) => {
    const operation = begin(kind);
    let result;
    try {
      result = await api.selectDirectory({
        protocolVersion: 1,
        purpose,
        requestId: operation.requestId,
      });
    } catch {
      failUnexpected(operation.requestId, operation.token);
      return null;
    }
    if (!result.ok) {
      fail(result.error, operation.requestId, operation.token);
      return null;
    }
    dispatch({
      purpose,
      selection: result.value,
      token: operation.token,
      type: 'onboarding-directory-selected',
    });
    return result.value;
  };

  const controller: OnboardingController = {
    async beginImport() {
      const source = await select('import', 'select-import-source');
      if (source === null) return;
      const operation = begin('preview-import');
      let result;
      try {
        result = await api.previewImport({
          directoryGrantId: source.grantId,
          protocolVersion: 1,
          requestId: operation.requestId,
        });
      } catch {
        failUnexpected(operation.requestId, operation.token);
        return;
      }
      if (!result.ok) {
        fail(result.error, operation.requestId, operation.token);
        return;
      }
      dispatch({
        preview: result.value,
        token: operation.token,
        type: 'onboarding-import-previewed',
      });
    },
    async cancelImport() {
      const state = getState();
      if (state.pending?.kind !== 'confirm-import') return;
      const targetRequestId = state.pending.requestId;
      const operation = begin(
        'cancel-import',
        createRequestId(),
        targetRequestId,
        state.pending.token,
      );
      let result;
      try {
        result = await api.cancelImport({
          protocolVersion: 1,
          requestId: operation.requestId,
          targetRequestId,
        });
      } catch {
        failUnexpected(operation.requestId, operation.token);
        return;
      }
      if (!result.ok) {
        fail(result.error, operation.requestId, operation.token);
        return;
      }
      dispatch({
        cancelled: result.value.cancelled,
        targetRequestId,
        token: operation.token,
        type: 'onboarding-import-cancelled',
      });
    },
    async confirmImport(input) {
      let state = getState();
      if (state.flow.kind !== 'import-review') return;
      const destination =
        state.flow.destination ?? (await select('import-destination', 'select-import-destination'));
      if (destination === null) return;
      state = getState();
      if (state.flow.kind !== 'import-review') return;
      const operation = begin('confirm-import');
      let result;
      try {
        result = await api.confirmImport({
          corrections: [...state.flow.corrections],
          destinationGrantId: destination.grantId,
          destinationName: input.destinationName,
          previewId: state.flow.preview.previewId,
          projectDescription: input.projectDescription,
          projectName: input.projectName,
          protocolVersion: 1,
          requestId: operation.requestId,
        });
      } catch {
        failUnexpected(operation.requestId, operation.token);
        return;
      }
      if (!result.ok) {
        fail(result.error, operation.requestId, operation.token);
        return;
      }
      dispatch({
        project: result.value,
        requestId: operation.requestId,
        token: operation.token,
        type: 'onboarding-project-activated',
      });
    },
    async createProject(input) {
      const state = getState();
      if (state.flow.kind !== 'create' || state.flow.directory === null) return;
      const operation = begin('create-project');
      let result;
      try {
        result = await api.createProject({
          description: input.description,
          directoryGrantId: state.flow.directory.grantId,
          name: input.name,
          protocolVersion: 1,
          requestId: operation.requestId,
        });
      } catch {
        failUnexpected(operation.requestId, operation.token);
        return;
      }
      if (!result.ok) {
        fail(result.error, operation.requestId, operation.token);
        return;
      }
      dispatch({
        project: result.value,
        requestId: operation.requestId,
        token: operation.token,
        type: 'onboarding-project-activated',
      });
    },
    dismissFlow() {
      dispatch({ type: 'onboarding-flow-dismissed' });
    },
    dismissFailure() {
      dispatch({ type: 'onboarding-failure-cleared' });
    },
    moveImportItem(id, toIndex) {
      dispatch({ id, toIndex, type: 'onboarding-import-item-moved' });
    },
    async openProject() {
      const directory = await select('open', 'select-open-directory');
      if (directory === null) return;
      const operation = begin('open-project');
      let result;
      try {
        result = await api.openProject({
          directoryGrantId: directory.grantId,
          protocolVersion: 1,
          requestId: operation.requestId,
        });
      } catch {
        failUnexpected(operation.requestId, operation.token);
        return;
      }
      if (!result.ok) {
        fail(result.error, operation.requestId, operation.token);
        return;
      }
      dispatch({
        project: result.value,
        requestId: operation.requestId,
        token: operation.token,
        type: 'onboarding-project-activated',
      });
    },
    selectCreateDirectory() {
      return select('create', 'select-create-directory').then(() => undefined);
    },
    selectImportDestination() {
      return select('import-destination', 'select-import-destination').then(() => undefined);
    },
    start() {
      generation += 1;
      const activeGeneration = generation;
      const attempt =
        recentAttempt ??
        (() => {
          const operation = begin('open-recent');
          return {
            operation,
            promise: api.openRecentProject({
              protocolVersion: 1,
              requestId: operation.requestId,
            }),
          };
        })();
      recentAttempt = attempt;
      const { operation } = attempt;
      void attempt.promise
        .then((result) => {
          if (activeGeneration !== generation) return;
          if (!result.ok) {
            fail(result.error, operation.requestId, operation.token);
          } else if (result.value === null) {
            dispatch({ token: operation.token, type: 'onboarding-recent-empty' });
          } else {
            dispatch({
              project: result.value,
              requestId: operation.requestId,
              token: operation.token,
              type: 'onboarding-project-activated',
            });
          }
        })
        .catch(() => {
          if (activeGeneration !== generation) return;
          dispatch({
            failure: { code: 'INTERNAL_ERROR', recoveryAction: 'retry' },
            requestId: operation.requestId,
            token: operation.token,
            type: 'onboarding-operation-failed',
          });
        })
        .finally(() => {
          if (recentAttempt === attempt) recentAttempt = null;
        });
      return () => {
        if (activeGeneration === generation) generation += 1;
      };
    },
    updateImportItem(id, patch) {
      dispatch({ id, patch, type: 'onboarding-import-item-updated' });
    },
  };

  return Object.freeze(controller);
}
