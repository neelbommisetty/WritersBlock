import { Prisma, type WritingSessionStatus } from '@prisma/client';
import { prisma } from '../db/client.js';
import type {
  WritingSessionEvaluationRecord,
  WritingSessionWithCurrentEvaluation,
} from './types.js';

const sessionInclude = {
  currentEvaluation: true,
} satisfies Prisma.WritingSessionInclude;

const toNullableJsonInput = (
  value: Prisma.InputJsonValue | null | undefined,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput | undefined => {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return Prisma.JsonNull;
  }

  return value;
};

export interface SaveWritingSessionInput {
  sessionId: string;
  userId: string;
  storySparkHistoryId?: string | null;
  title?: string | null;
  status?: WritingSessionStatus;
  includePromptAdherence?: boolean;
  content?: Prisma.InputJsonValue | null;
  plainText?: string | null;
}

export const fetchSessionForUser = async ({
  sessionId,
  userId,
}: {
  readonly sessionId: string;
  readonly userId: string;
}): Promise<WritingSessionWithCurrentEvaluation | undefined> => {
  const session = await prisma.writingSession.findUnique({
    where: { id: sessionId },
    include: sessionInclude,
  });

  if (!session || session.clerkUserId !== userId) {
    return undefined;
  }

  return session;
};

export const fetchLastSessionForStory = async ({
  storySparkHistoryId,
  userId,
}: {
  readonly storySparkHistoryId: string;
  readonly userId: string;
}): Promise<WritingSessionWithCurrentEvaluation | undefined> => {
  const session = await prisma.writingSession.findFirst({
    where: {
      storySparkHistoryId,
      clerkUserId: userId,
    },
    include: sessionInclude,
    orderBy: {
      updatedAt: 'desc',
    },
  });

  return session ?? undefined;
};

export interface ListWritingSessionsOptions {
  readonly userId: string;
  readonly limit?: number;
  readonly offset?: number;
}

export const listWritingSessions = async ({
  userId,
  limit = 50,
  offset = 0,
}: ListWritingSessionsOptions): Promise<WritingSessionWithCurrentEvaluation[]> => {
  const sessions = await prisma.writingSession.findMany({
    where: {
      clerkUserId: userId,
    },
    include: sessionInclude,
    orderBy: {
      updatedAt: 'desc',
    },
    take: limit,
    skip: offset,
  });

  return sessions;
};

export const countWritingSessions = async ({
  userId,
}: {
  readonly userId: string;
}): Promise<number> => {
  return prisma.writingSession.count({
    where: {
      clerkUserId: userId,
    },
  });
};

export const saveWritingSession = async ({
  sessionId,
  userId,
  storySparkHistoryId,
  title,
  status,
  includePromptAdherence,
  content,
  plainText,
}: SaveWritingSessionInput): Promise<WritingSessionWithCurrentEvaluation> => {
  const existing = await prisma.writingSession.findUnique({
    where: { id: sessionId },
  });

  const data: Prisma.WritingSessionUncheckedCreateInput = {
    id: sessionId,
    clerkUserId: userId,
    includePromptAdherence: includePromptAdherence ?? true,
    status: status ?? 'IN_PROGRESS',
    ...(storySparkHistoryId !== undefined ? { storySparkHistoryId } : {}),
    ...(title !== undefined ? { title } : {}),
    ...(content !== undefined ? { content: toNullableJsonInput(content) } : {}),
    ...(plainText !== undefined ? { contentText: plainText } : {}),
  };

  if (!existing) {
    return prisma.writingSession.create({
      data,
      include: sessionInclude,
    });
  }

  if (existing.clerkUserId !== userId) {
    throw new Error('FORBIDDEN_SESSION_ACCESS');
  }

  const updateData: Prisma.WritingSessionUpdateInput = {};

  if (storySparkHistoryId !== undefined) {
    updateData.storySparkHistory =
      storySparkHistoryId === null
        ? { disconnect: true }
        : { connect: { id: storySparkHistoryId } };
  }

  if (status !== undefined) {
    updateData.status = status;
  }

  if (includePromptAdherence !== undefined) {
    updateData.includePromptAdherence = includePromptAdherence;
  }

  if (title !== undefined) {
    updateData.title = title;
  }

  if (content !== undefined) {
    updateData.content = toNullableJsonInput(content);
  }

  if (plainText !== undefined) {
    updateData.contentText = plainText;
  }

  if (Object.keys(updateData).length === 0) {
    return prisma.writingSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: sessionInclude,
    });
  }

  return prisma.writingSession.update({
    where: { id: sessionId },
    data: updateData,
    include: sessionInclude,
  });
};

export interface RecordEvaluationInput {
  sessionId: string;
  userId: string;
  includePromptAdherence: boolean;
  promptAdherenceScore?: number | null;
  breakdown?: Prisma.InputJsonValue | null;
  nextSteps?: Prisma.InputJsonValue | null;
  metadata?: Prisma.InputJsonValue | null;
  durationMs?: number | null;
  errorCode?: string | null;
}

export const recordWritingSessionEvaluation = async ({
  sessionId,
  userId,
  includePromptAdherence,
  promptAdherenceScore,
  breakdown,
  nextSteps,
  metadata,
  durationMs,
  errorCode,
}: RecordEvaluationInput): Promise<WritingSessionEvaluationRecord | undefined> => {
  const session = await prisma.writingSession.findUnique({
    where: { id: sessionId },
  });

  if (!session || session.clerkUserId !== userId) {
    return undefined;
  }

  const evaluation = await prisma.$transaction(async (tx) => {
    const created = await tx.writingSessionEvaluation.create({
      data: {
        sessionId,
        includePromptAdherence,
        promptAdherenceScore: promptAdherenceScore ?? null,
        breakdown: breakdown ?? undefined,
        nextSteps: nextSteps ?? undefined,
        metadata: metadata ?? undefined,
        durationMs: durationMs ?? undefined,
        errorCode: errorCode ?? undefined,
      },
    });

    await tx.writingSession.update({
      where: { id: sessionId },
      data: {
        currentEvaluationId: created.id,
        includePromptAdherence,
      },
    });

    return created;
  });

  return evaluation;
};
