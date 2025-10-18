export type PromptStatusValue = 'BACKLOG' | 'IN_PROGRESS' | 'COMPLETED' | 'ARCHIVED';

export const PROMPT_STATUS_VALUES: readonly PromptStatusValue[] = [
  'BACKLOG',
  'IN_PROGRESS',
  'COMPLETED',
  'ARCHIVED',
] as const;

export const PROMPT_HISTORY_GROUP_KEYS = [
  'favorites',
  'backlog',
  'inProgress',
  'completed',
  'archived',
] as const;

export type PromptHistoryGroupKey = (typeof PROMPT_HISTORY_GROUP_KEYS)[number];

export interface PromptHistoryPromptSnapshot {
  readonly title: string | null;
  readonly body: string | null;
  readonly hint: string | null;
}

export interface PromptHistoryGenreSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
}

export interface PromptHistoryPlotPointSummary {
  readonly id: string;
  readonly name: string;
  readonly premise: string | null;
  readonly conflict: string | null;
  readonly novelty: string | null;
  readonly description: string | null;
}

export interface PromptHistoryWorldSettingSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly worldTime: string | null;
  readonly scale: string | null;
  readonly worldType: string | null;
}

export interface PromptHistoryEntry {
  readonly id: string;
  readonly status: PromptStatusValue;
  readonly isFavorite: boolean;
  readonly includeHint: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly prompt: PromptHistoryPromptSnapshot;
  readonly genre: PromptHistoryGenreSummary;
  readonly plotPoint: PromptHistoryPlotPointSummary;
  readonly worldSetting: PromptHistoryWorldSettingSummary;
}

export type PromptHistoryGroups = Record<PromptHistoryGroupKey, PromptHistoryEntry[]>;

export interface PromptHistoryListResponse {
  readonly total: number;
  readonly prompts: PromptHistoryEntry[];
}

export interface PromptHistoryGroupedResponse {
  readonly total: number;
  readonly groups: PromptHistoryGroups;
}

export interface PromptHistoryFilterOptions {
  readonly statuses?: readonly PromptStatusValue[];
  readonly favorite?: boolean;
  readonly genreId?: string;
  readonly plotPointId?: string;
  readonly worldSettingId?: string;
}

export interface PromptHistoryUpdatePayload {
  readonly status?: PromptStatusValue;
  readonly isFavorite?: boolean;
}

export const isPromptStatusValue = (candidate: string): candidate is PromptStatusValue =>
  PROMPT_STATUS_VALUES.includes(candidate as PromptStatusValue);
