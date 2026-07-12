import { ImportCorrectionSchema } from '../../contracts/project-onboarding.js';
import type {
  ConfirmImportRequest,
  DirectorySelectionResult,
  ImportPreview,
  OnboardingError,
  ProjectSummary,
} from '../../contracts/project-onboarding.js';

export type DirectorySelection = NonNullable<
  Extract<DirectorySelectionResult, { readonly ok: true }>['value']
>;
export type ImportCorrection = ConfirmImportRequest['corrections'][number];
export type ImportCorrectionPatch = Partial<
  Pick<ImportCorrection, 'artifactType' | 'included' | 'targetRelativePath' | 'title'>
>;

export interface OnboardingFailure {
  readonly code: OnboardingError['code'];
  readonly recoveryAction: OnboardingError['recoveryAction'];
}

export type OnboardingOperationKind =
  | 'cancel-import'
  | 'confirm-import'
  | 'create-project'
  | 'open-project'
  | 'open-recent'
  | 'preview-import'
  | 'select-create-directory'
  | 'select-import-destination'
  | 'select-import-source'
  | 'select-open-directory';

export interface PendingOnboardingOperation {
  readonly kind: OnboardingOperationKind;
  readonly requestId: string;
  readonly targetConfirmRequestId?: string;
  readonly targetConfirmToken?: number;
  readonly token: number;
}

export type OnboardingFlow =
  | { readonly kind: 'landing' }
  | { readonly directory: DirectorySelection | null; readonly kind: 'create' }
  | { readonly directory: DirectorySelection | null; readonly kind: 'open' }
  | { readonly kind: 'import-source'; readonly source: DirectorySelection | null }
  | {
      readonly corrections: readonly ImportCorrection[];
      readonly destination: DirectorySelection | null;
      readonly kind: 'import-review';
      readonly preview: ImportPreview;
    };

export interface OnboardingState {
  readonly activeProject: ProjectSummary | null;
  readonly failure: OnboardingFailure | null;
  readonly flow: OnboardingFlow;
  readonly lastOperationToken: number;
  readonly pending: PendingOnboardingOperation | null;
}

export const INITIAL_ONBOARDING_STATE: OnboardingState = Object.freeze({
  activeProject: null,
  failure: null,
  flow: Object.freeze({ kind: 'landing' }),
  lastOperationToken: 0,
  pending: null,
});

export type DirectoryPurpose = 'create' | 'import' | 'import-destination' | 'open';

export type OnboardingAction =
  | {
      readonly kind: OnboardingOperationKind;
      readonly requestId: string;
      readonly targetConfirmRequestId?: string;
      readonly targetConfirmToken?: number;
      readonly token: number;
      readonly type: 'onboarding-operation-started';
    }
  | {
      readonly purpose: DirectoryPurpose;
      readonly selection: DirectorySelection | null;
      readonly token: number;
      readonly type: 'onboarding-directory-selected';
    }
  | {
      readonly preview: ImportPreview;
      readonly token: number;
      readonly type: 'onboarding-import-previewed';
    }
  | {
      readonly project: ProjectSummary;
      readonly requestId: string;
      readonly token: number;
      readonly type: 'onboarding-project-activated';
    }
  | { readonly token: number; readonly type: 'onboarding-recent-empty' }
  | {
      readonly failure: OnboardingFailure;
      readonly requestId: string;
      readonly token: number;
      readonly type: 'onboarding-operation-failed';
    }
  | {
      readonly cancelled: boolean;
      readonly targetRequestId: string;
      readonly token: number;
      readonly type: 'onboarding-import-cancelled';
    }
  | {
      readonly id: ImportCorrection['id'];
      readonly patch: ImportCorrectionPatch;
      readonly type: 'onboarding-import-item-updated';
    }
  | {
      readonly id: ImportCorrection['id'];
      readonly toIndex: number;
      readonly type: 'onboarding-import-item-moved';
    }
  | { readonly type: 'onboarding-failure-cleared' }
  | { readonly type: 'onboarding-flow-dismissed' };

function isNewOperationToken(state: OnboardingState, token: number): boolean {
  return Number.isSafeInteger(token) && token > state.lastOperationToken;
}

function matchesPending(state: OnboardingState, token: number): boolean {
  return state.pending !== null && state.pending.token === token;
}

function acceptsConfirmCompletion(
  state: OnboardingState,
  requestId: string,
  token: number,
): boolean {
  if (state.pending === null) return false;
  if (state.pending.kind === 'confirm-import') {
    return state.pending.requestId === requestId && state.pending.token === token;
  }
  return (
    state.pending.kind === 'cancel-import' && state.pending.targetConfirmRequestId === requestId
  );
}

function normalizeCorrections(
  corrections: readonly ImportCorrection[],
): readonly ImportCorrection[] {
  return [...corrections]
    .sort((left, right) => left.order - right.order)
    .map((correction, order) => ({ ...correction, order }));
}

function correctionsFromPreview(preview: ImportPreview): readonly ImportCorrection[] {
  return normalizeCorrections(
    preview.items.map(({ artifactType, id, included, order, targetRelativePath, title }) => ({
      artifactType,
      id,
      included,
      order,
      targetRelativePath,
      title,
    })),
  );
}

export function onboardingReducer(
  state: OnboardingState,
  action: OnboardingAction,
): OnboardingState {
  switch (action.type) {
    case 'onboarding-operation-started': {
      if (!isNewOperationToken(state, action.token)) return state;
      const flow =
        action.kind === 'select-create-directory'
          ? ({ directory: null, kind: 'create' } as const)
          : action.kind === 'select-open-directory'
            ? ({ directory: null, kind: 'open' } as const)
            : action.kind === 'select-import-source'
              ? ({ kind: 'import-source', source: null } as const)
              : state.flow;
      return {
        ...state,
        failure: null,
        flow,
        lastOperationToken: action.token,
        pending: {
          kind: action.kind,
          requestId: action.requestId,
          targetConfirmRequestId: action.targetConfirmRequestId,
          targetConfirmToken: action.targetConfirmToken,
          token: action.token,
        },
      };
    }
    case 'onboarding-directory-selected': {
      if (!matchesPending(state, action.token)) return state;
      if (action.purpose === 'import-destination') {
        if (state.flow.kind !== 'import-review') return state;
        return {
          ...state,
          flow: { ...state.flow, destination: action.selection },
          pending: null,
        };
      }
      const flow =
        action.purpose === 'create'
          ? ({ directory: action.selection, kind: 'create' } as const)
          : action.purpose === 'open'
            ? ({ directory: action.selection, kind: 'open' } as const)
            : ({ kind: 'import-source', source: action.selection } as const);
      return { ...state, flow, pending: null };
    }
    case 'onboarding-import-previewed':
      if (!matchesPending(state, action.token)) return state;
      return {
        ...state,
        flow: {
          corrections: correctionsFromPreview(action.preview),
          destination: null,
          kind: 'import-review',
          preview: action.preview,
        },
        pending: null,
      };
    case 'onboarding-project-activated': {
      const isConfirm =
        state.pending?.kind === 'confirm-import' || state.pending?.kind === 'cancel-import';
      if (
        isConfirm
          ? !acceptsConfirmCompletion(state, action.requestId, action.token)
          : !matchesPending(state, action.token)
      ) {
        return state;
      }
      return {
        ...state,
        activeProject: action.project,
        failure: null,
        flow: { kind: 'landing' },
        pending: null,
      };
    }
    case 'onboarding-recent-empty':
      if (!matchesPending(state, action.token)) return state;
      return { ...state, pending: null };
    case 'onboarding-operation-failed': {
      const isConfirmFailure =
        state.pending?.kind === 'confirm-import' || state.pending?.kind === 'cancel-import';
      if (
        isConfirmFailure
          ? !acceptsConfirmCompletion(state, action.requestId, action.token)
          : !matchesPending(state, action.token)
      ) {
        return state;
      }
      if (action.failure.code === 'IMPORT_CANCELLED') {
        return { ...state, failure: null, pending: null };
      }
      return { ...state, failure: action.failure, pending: null };
    }
    case 'onboarding-import-cancelled': {
      if (
        state.pending?.kind !== 'cancel-import' ||
        state.pending.token !== action.token ||
        state.pending.targetConfirmRequestId !== action.targetRequestId
      ) {
        return state;
      }
      if (action.cancelled) return { ...state, failure: null, pending: null };
      return {
        ...state,
        pending: {
          kind: 'confirm-import',
          requestId: action.targetRequestId,
          token: state.pending.targetConfirmToken ?? action.token,
        },
      };
    }
    case 'onboarding-import-item-updated': {
      if (state.flow.kind !== 'import-review' || state.pending !== null) return state;
      const index = state.flow.corrections.findIndex(({ id }) => id === action.id);
      if (index < 0) return state;
      const candidate = ImportCorrectionSchema.safeParse({
        ...state.flow.corrections[index],
        ...action.patch,
      });
      if (!candidate.success) return state;
      const corrections = [...state.flow.corrections];
      corrections[index] = candidate.data;
      return { ...state, flow: { ...state.flow, corrections } };
    }
    case 'onboarding-import-item-moved': {
      if (
        state.flow.kind !== 'import-review' ||
        state.pending !== null ||
        !Number.isInteger(action.toIndex) ||
        action.toIndex < 0 ||
        action.toIndex >= state.flow.corrections.length
      ) {
        return state;
      }
      const corrections = [...state.flow.corrections].sort(
        (left, right) => left.order - right.order,
      );
      const fromIndex = corrections.findIndex(({ id }) => id === action.id);
      if (fromIndex < 0 || fromIndex === action.toIndex) return state;
      const [moved] = corrections.splice(fromIndex, 1);
      if (moved === undefined) return state;
      corrections.splice(action.toIndex, 0, moved);
      return {
        ...state,
        flow: {
          ...state.flow,
          corrections: corrections.map((correction, order) => ({ ...correction, order })),
        },
      };
    }
    case 'onboarding-failure-cleared':
      if (state.failure === null) return state;
      return { ...state, failure: null };
    case 'onboarding-flow-dismissed':
      if (state.pending !== null) return state;
      return { ...state, failure: null, flow: { kind: 'landing' } };
  }
}
