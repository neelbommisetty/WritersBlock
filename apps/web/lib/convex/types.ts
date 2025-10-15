import type { Id } from "@/convex/_generated/dataModel";
import type {
  GeneratePromptResult,
  PlotPoint,
  WorldSetting,
} from "@writers-block/story-prompt-generator";

import type { PromptGenreSummary } from "@/lib/api/client";

export type SelectionState = {
  readonly genreId: string | null;
  readonly plotPointId: string | null;
  readonly worldSettingId: string | null;
};

export type PromptRequestState = {
  readonly genreId: string;
  readonly plotPointId: string;
  readonly worldSettingId: string;
};

export type PromptResultSource = "random" | "custom" | "regenerate";

export type PromptResultView = {
  readonly id: Id<"promptHistory">;
  readonly request: PromptRequestState;
  readonly response: {
    readonly prompt: GeneratePromptResult;
    readonly genre: PromptGenreSummary;
    readonly plotPoint: PlotPoint;
    readonly worldSetting: WorldSetting;
  };
  readonly source: PromptResultSource;
  readonly createdAt: number;
};

export type PromptStateSnapshot = {
  readonly selection: SelectionState;
  readonly lastRequest: PromptRequestState | null;
  readonly lastResult: PromptResultView | null;
};
