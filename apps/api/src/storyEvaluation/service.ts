export interface PromptContext {
  storySparkHistoryId: string;
  genre?: unknown;
  plotPoint?: unknown;
  worldSetting?: unknown;
}

export interface BrainDumpPayload {
  plainText: string;
  richText: unknown;
}

export interface PromptAdherenceRequest {
  sessionId: string;
  userId: string;
  includePromptAdherence: boolean;
  brainDump: BrainDumpPayload;
  promptContext?: PromptContext;
}

export interface PromptAdherenceResult {
  promptAdherenceScore: number | null;
  breakdown: unknown;
  metadata: unknown;
  durationMs: number | null;
}

export interface NextStepsRequest {
  sessionId: string;
  userId: string;
  brainDump: BrainDumpPayload;
  promptContext?: PromptContext;
  includePromptAdherence: boolean;
}

export interface NextStepsResult {
  nextSteps: unknown;
  metadata: unknown;
  durationMs: number | null;
}

const stubAdherenceBreakdown = {
  genre: {
    status: 'worksWell',
    rationale: 'Stub evaluator: overall genre tone matches expectations.',
  },
  plotPoint: {
    status: 'partially',
    rationale: 'Stub evaluator: call out the key plot beat explicitly to strengthen alignment.',
  },
  worldSetting: {
    status: 'missing',
    rationale: 'Stub evaluator: add vivid details about the world to anchor the setting.',
  },
} as const;

const buildStubMetadata = (durationMs: number) => ({
  durationMs,
  source: 'stub-evaluator',
});

export const requestPromptAdherence = ({
  sessionId,
  userId,
  includePromptAdherence,
  brainDump,
  promptContext,
}: PromptAdherenceRequest): Promise<PromptAdherenceResult> => {
  void sessionId;
  void userId;
  void brainDump;
  void promptContext;

  if (!includePromptAdherence) {
    return Promise.resolve({
      promptAdherenceScore: null,
      breakdown: null,
      metadata: buildStubMetadata(0),
      durationMs: 0,
    });
  }

  const score = 6.6;
  const durationMs = 320;

  return Promise.resolve({
    promptAdherenceScore: score,
    breakdown: stubAdherenceBreakdown,
    metadata: buildStubMetadata(durationMs),
    durationMs,
  });
};

export const requestNextSteps = ({
  sessionId,
  userId,
  brainDump,
  promptContext,
  includePromptAdherence,
}: NextStepsRequest): Promise<NextStepsResult> => {
  void sessionId;
  void userId;
  void brainDump;
  void promptContext;
  void includePromptAdherence;

  const suggestions = [
    { bucket: 'refine the draft', tip: 'Tighten the central spark into one vivid sentence.' },
    { bucket: 'build characters', tip: 'Add a contrasting trait that pushes your protagonist.' },
    { bucket: 'define stakes & conflict', tip: 'Spell out what happens if the plan fails.' },
  ];

  const durationMs = 210;

  return Promise.resolve({
    nextSteps: suggestions,
    metadata: buildStubMetadata(durationMs),
    durationMs,
  });
};
