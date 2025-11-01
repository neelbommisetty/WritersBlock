export interface StorySparkSnapshot {
  readonly title: string | null;
  readonly body: string | null;
  readonly hint: string | null;
}

export interface StorySparkGenreSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
}

export interface StorySparkPlotPointSummary {
  readonly id: string;
  readonly name: string;
  readonly premise: string | null;
  readonly conflict: string | null;
  readonly novelty: string | null;
  readonly description: string | null;
}

export interface StorySparkWorldSettingSummary {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly worldTime: string | null;
  readonly scale: string | null;
  readonly worldType: string | null;
}

export interface StorySparkHistoryEntry {
  readonly id: string;
  readonly isFavorite: boolean;
  readonly includeHint: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly storySpark: StorySparkSnapshot;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: StorySparkPlotPointSummary;
  readonly worldSetting: StorySparkWorldSettingSummary;
  readonly hasActiveSession?: boolean;
}

export interface StorySparkHistoryListResponse {
  readonly total: number;
  readonly storySparks: StorySparkHistoryEntry[];
}

export interface StorySparkHistoryFilterOptions {
  readonly favorite?: boolean;
  readonly genreId?: string;
  readonly plotPointId?: string;
  readonly worldSettingId?: string;
}

export interface StorySparkHistoryUpdatePayload {
  readonly isFavorite?: boolean;
}
