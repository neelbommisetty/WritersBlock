import type {
  Genre,
  PlotPoint,
  PromptBatchMode,
  WorldSetting,
} from '@writers-block/prompt-core';

export interface PromptResponse {
  prompt: string;
  seed: number;
  genre: Genre;
  plotPoint: PlotPoint;
  setting: WorldSetting;
}

export interface PromptBatchMeta {
  count: number;
  mode: PromptBatchMode;
  seed: number | null;
}

export interface BulkPromptResponse {
  prompts: PromptResponse[];
  meta: PromptBatchMeta;
}
