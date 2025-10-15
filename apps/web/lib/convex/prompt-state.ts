'use client';

import { useCallback, useMemo } from 'react';
import { useMutation, useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';

import type {
  PromptRequestState,
  PromptResultSource,
  PromptResultView,
  PromptStateSnapshot,
  SelectionState,
} from './types';

type UsePromptStateResult = {
  readonly state: PromptStateSnapshot | null;
  readonly isLoading: boolean;
  readonly isAuthenticated: boolean;
};

type PersistSelectionParams = SelectionState;

type RecordPromptResultParams = {
  readonly source: PromptResultSource;
  readonly request: PromptRequestState;
  readonly response: PromptResultView['response'];
};

export const interpretPromptState = (
  snapshot: PromptStateSnapshot | null | undefined,
): UsePromptStateResult => {
  const isLoading = snapshot === undefined;
  const state = snapshot ?? null;
  const isAuthenticated = snapshot !== undefined && snapshot !== null;

  return {
    state,
    isLoading,
    isAuthenticated,
  };
};

export const usePromptState = (): UsePromptStateResult => {
  const data = useQuery(api.promptStates.getCurrentState);
  return useMemo(() => interpretPromptState(data), [data]);
};

export const usePersistPromptSelection = () => {
  const mutation = useMutation(api.promptStates.saveSelection);

  return useCallback(
    (selection: PersistSelectionParams) =>
      mutation({
        genreId: selection.genreId,
        plotPointId: selection.plotPointId,
        worldSettingId: selection.worldSettingId,
      }),
    [mutation],
  );
};

export const useRecordPromptResult = () => {
  const mutation = useMutation(api.promptHistory.recordPromptResult);

  return useCallback(
    (params: RecordPromptResultParams) =>
      mutation({
        source: params.source,
        request: {
          genreId: params.request.genreId,
          plotPointId: params.request.plotPointId,
          worldSettingId: params.request.worldSettingId,
        },
        response: params.response,
      }),
    [mutation],
  );
};
