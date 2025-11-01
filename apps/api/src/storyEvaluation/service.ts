import type { EvaluationContext, DraftContent } from '@writers-block/story-evaluation-engine';
import {
  storyDraftAdherence,
  storyDraftNextSteps,
  type AdherenceResult,
} from '@writers-block/story-evaluation-engine';

/**
 * API-specific prompt context including story spark history ID.
 * This extends the evaluation context with API concerns.
 */
export interface PromptContext {
  storySparkHistoryId: string;
  genre?: unknown;
  plotPoint?: unknown;
  worldSetting?: unknown;
}

/**
 * API-specific brain dump payload structure.
 */
export interface BrainDumpPayload {
  plainText: string;
  richText: unknown;
}

/**
 * API request for prompt adherence evaluation.
 * Includes session and user identifiers for API-specific concerns.
 */
export interface PromptAdherenceRequest {
  sessionId: string;
  userId: string;
  includePromptAdherence: boolean;
  brainDump: BrainDumpPayload;
  promptContext?: PromptContext;
}

/**
 * API result for prompt adherence evaluation.
 */
export interface PromptAdherenceResult {
  promptAdherenceScore: number | null;
  breakdown: unknown;
  metadata: unknown;
  durationMs: number | null;
}

/**
 * API request for next steps evaluation.
 */
export interface NextStepsRequest {
  sessionId: string;
  userId: string;
  brainDump: BrainDumpPayload;
  promptContext?: PromptContext;
  includePromptAdherence: boolean;
}

/**
 * API result for next steps evaluation.
 */
export interface NextStepsResult {
  nextSteps: unknown;
  metadata: unknown;
  durationMs: number | null;
}

/**
 * Maps API PromptContext to package EvaluationContext.
 * Removes API-specific concerns (storySparkHistoryId) and validates structure.
 */
const mapPromptContextToEvaluationContext = (
  promptContext: PromptContext,
): EvaluationContext => {
  const genre = promptContext.genre as { id: string; name: string; description: string } | undefined;
  const plotPoint = promptContext.plotPoint as
    | {
        id: string;
        plotPoint: string;
        premise: string;
        conflict?: string;
        novelty?: 'traditional' | 'novel';
      }
    | undefined;
  const worldSetting = promptContext.worldSetting as
    | {
        id: string;
        name: string;
        description: string;
        worldTime?: string;
        scale?: string;
        worldType?: string;
        novelty?: 'traditional' | 'novel';
      }
    | undefined;

  if (!genre || !plotPoint || !worldSetting) {
    throw new Error('Prompt context must include genre, plotPoint, and worldSetting');
  }

  return {
    genre: {
      id: genre.id,
      name: genre.name,
      description: genre.description,
    },
    plotPoint: {
      id: plotPoint.id,
      plotPoint: plotPoint.plotPoint,
      premise: plotPoint.premise,
      conflict: plotPoint.conflict,
      novelty: plotPoint.novelty,
    },
    worldSetting: {
      id: worldSetting.id,
      name: worldSetting.name,
      description: worldSetting.description,
      worldTime: worldSetting.worldTime,
      scale: worldSetting.scale,
      worldType: worldSetting.worldType,
      novelty: worldSetting.novelty,
    },
  };
};

/**
 * Maps API BrainDumpPayload to package DraftContent.
 */
const mapBrainDumpToDraftContent = (brainDump: BrainDumpPayload): DraftContent => ({
  plainText: brainDump.plainText,
  richText: brainDump.richText,
});

/**
 * API wrapper for prompt adherence evaluation.
 * Handles API-specific concerns (session/user validation, error mapping) and delegates
 * core evaluation logic to the story-evaluation-engine package.
 */
export const requestPromptAdherence = async ({
  sessionId,
  userId,
  includePromptAdherence,
  brainDump,
  promptContext,
}: PromptAdherenceRequest): Promise<PromptAdherenceResult> => {
  // API-specific validation: sessionId and userId are logged but not used by package
  void sessionId;
  void userId;

  if (!includePromptAdherence) {
    return {
      promptAdherenceScore: null,
      breakdown: null,
      metadata: { source: 'api-service', durationMs: 0 },
      durationMs: 0,
    };
  }

  if (!promptContext) {
    throw new Error('Prompt context is required for adherence evaluation');
  }

  try {
    const evaluationContext = mapPromptContextToEvaluationContext(promptContext);
    const draftContent = mapBrainDumpToDraftContent(brainDump);

    const result = await storyDraftAdherence(
      {
        context: evaluationContext,
        draftContent,
      },
      {
        // Allow provider override via environment or config if needed
      },
    );

    return {
      promptAdherenceScore: result.promptAdherenceScore,
      breakdown: result.breakdown,
      metadata: result.metadata,
      durationMs: result.durationMs,
    };
  } catch (error) {
    // Re-throw with API context if needed
    if (error instanceof Error) {
      throw new Error(`Adherence evaluation failed: ${error.message}`);
    }
    throw error;
  }
};

/**
 * API wrapper for next steps evaluation.
 * Handles API-specific concerns and delegates to the story-evaluation-engine package.
 */
export const requestNextSteps = async ({
  sessionId,
  userId,
  brainDump,
  promptContext,
  includePromptAdherence,
}: NextStepsRequest): Promise<NextStepsResult> => {
  // API-specific validation: sessionId and userId are logged but not used by package
  void sessionId;
  void userId;
  void includePromptAdherence;

  try {
    const draftContent = mapBrainDumpToDraftContent(brainDump);
    const evaluationContext = promptContext
      ? mapPromptContextToEvaluationContext(promptContext)
      : undefined;

    // Note: adherenceResult could be passed here if we want next steps to consider
    // the adherence evaluation, but currently the API calls them sequentially
    // and doesn't pass the adherence result. This could be enhanced in the future.
    const result = await storyDraftNextSteps(
      {
        draftContent,
        context: evaluationContext,
      },
      {
        // Allow provider override via environment or config if needed
      },
    );

    return {
      nextSteps: result.nextSteps,
      metadata: result.metadata,
      durationMs: result.durationMs,
    };
  } catch (error) {
    // Re-throw with API context if needed
    if (error instanceof Error) {
      throw new Error(`Next steps evaluation failed: ${error.message}`);
    }
    throw error;
  }
};
