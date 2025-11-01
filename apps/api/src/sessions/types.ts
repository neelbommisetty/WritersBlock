import type { Prisma } from '@prisma/client';

export type WritingSessionWithCurrentEvaluation = Prisma.WritingSessionGetPayload<{
  include: { currentEvaluation: true };
}>;

export type WritingSessionEvaluationRecord = Prisma.WritingSessionEvaluationGetPayload<{
  include: { session: false };
}>;

export interface WritingSessionResponse {
  id: string;
  storySparkHistoryId: string | null;
  title: string | null;
  status: string;
  includePromptAdherence: boolean;
  content: unknown;
  plainText: string | null;
  currentEvaluationId: string | null;
  currentEvaluation: WritingSessionEvaluationResponse | null;
  createdAt: string;
  updatedAt: string;
}

export interface WritingSessionEvaluationResponse {
  id: string;
  sessionId: string;
  includePromptAdherence: boolean;
  promptAdherenceScore: number | null;
  breakdown: unknown;
  nextSteps: unknown;
  metadata: unknown;
  durationMs: number | null;
  errorCode: string | null;
  evaluatedAt: string;
}

export const mapSessionToResponse = (
  session: WritingSessionWithCurrentEvaluation,
): WritingSessionResponse => ({
  id: session.id,
  storySparkHistoryId: session.storySparkHistoryId ?? null,
  title: session.title ?? null,
  status: session.status,
  includePromptAdherence: session.includePromptAdherence,
  content: session.content ?? null,
  plainText: session.contentText ?? null,
  currentEvaluationId: session.currentEvaluationId ?? null,
  currentEvaluation: session.currentEvaluation
    ? mapEvaluationToResponse(session.currentEvaluation)
    : null,
  createdAt: session.createdAt.toISOString(),
  updatedAt: session.updatedAt.toISOString(),
});

export const mapEvaluationToResponse = (
  evaluation: WritingSessionEvaluationRecord,
): WritingSessionEvaluationResponse => ({
  id: evaluation.id,
  sessionId: evaluation.sessionId,
  includePromptAdherence: evaluation.includePromptAdherence,
  promptAdherenceScore:
    typeof evaluation.promptAdherenceScore === 'number' ? evaluation.promptAdherenceScore : null,
  breakdown: evaluation.breakdown ?? null,
  nextSteps: evaluation.nextSteps ?? null,
  metadata: evaluation.metadata ?? null,
  durationMs: typeof evaluation.durationMs === 'number' ? evaluation.durationMs : null,
  errorCode: evaluation.errorCode ?? null,
  evaluatedAt: evaluation.evaluatedAt.toISOString(),
});
