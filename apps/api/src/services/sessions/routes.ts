import type { Context } from 'hono';
import type { Prisma } from '@prisma/client';
import { createLogger } from '@writers-block/logger';
import {
  EvaluateWritingSessionSchema,
  UpdateWritingSessionSchema,
  WritingSessionIdSchema,
} from '../../sessions/contract.js';
import {
  recordWritingSessionEvaluation,
  saveWritingSession,
  fetchSessionForUser,
  fetchLastSessionForStory,
  listWritingSessions,
  countWritingSessions,
} from '../../sessions/service.js';
import {
  mapEvaluationToResponse,
  mapSessionToResponse,
  type WritingSessionEvaluationResponse,
  type WritingSessionResponse,
} from '../../sessions/types.js';
import {
  requestNextSteps,
  requestPromptAdherence,
  type PromptContext,
} from '../../storyEvaluation/service.js';
import { findStorySparkHistoryForUser } from '../../storySparkHistory/service.js';
import { capturePromptEvent } from '../../analytics/posthog.js';
import { ensureAuthenticated, respondForbidden } from '../auth.js';
import { buildStorySparkContext, formatErrorResponse, resolveDistinctId } from '../utils.js';

const logger = createLogger('api:sessions');

export const listSessions = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();
  const route = '/sessions';
  const method = 'GET';

  logger.info('GET /sessions - Request received', { distinctId });

  const url = new URL(c.req.url, 'http://localhost');
  const limitParam = url.searchParams.get('limit');
  const offsetParam = url.searchParams.get('offset');

  const parsedLimit = limitParam !== null ? Number.parseInt(limitParam, 10) : NaN;
  const limit = Number.isNaN(parsedLimit) ? 50 : Math.max(1, Math.min(100, parsedLimit));
  const parsedOffset = offsetParam !== null ? Number.parseInt(offsetParam, 10) : NaN;
  const offset = Number.isNaN(parsedOffset) ? 0 : Math.max(0, parsedOffset);

  try {
    const [sessions, total] = await Promise.all([
      listWritingSessions({
        userId: authCheck.userId,
        limit,
        offset,
      }),
      countWritingSessions({
        userId: authCheck.userId,
      }),
    ]);

    const response = {
      sessions: sessions.map(mapSessionToResponse),
      total,
    };

    capturePromptEvent({
      event: 'session.list_succeeded',
      distinctId,
      properties: {
        route,
        method,
        count: sessions.length,
        limit,
        offset,
        durationMs: Date.now() - start,
      },
    });

    logger.info('GET /sessions - Request succeeded', {
      count: sessions.length,
      limit,
      offset,
      durationMs: Date.now() - start,
    });

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error listing sessions.';

    capturePromptEvent({
      event: 'session.list_failure',
      distinctId,
      properties: {
        route,
        method,
        errorCode: 'LIST_FAILED',
        durationMs: Date.now() - start,
      },
    });

    logger.error('Failed to list writing sessions', {
      error: message,
    });

    return c.json(formatErrorResponse('LIST_FAILED', 'Failed to list writing sessions.'), 500);
  }
};

export const getSession = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();

  const rawSessionId = c.req.param('sessionId') ?? '';
  logger.info('GET /sessions/[sessionId] - Request received', {
    sessionId: rawSessionId,
    distinctId,
  });

  const sessionIdValidation = WritingSessionIdSchema.safeParse(rawSessionId);
  if (!sessionIdValidation.success) {
    const message = sessionIdValidation.error.issues[0]?.message ?? 'Invalid session id.';
    capturePromptEvent({
      event: 'session.load_invalid',
      distinctId,
      properties: {
        route: `/sessions/${rawSessionId}`,
        method: 'GET',
        sessionId: rawSessionId,
        errorCode: 'INVALID_SESSION_ID',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_ID', message), 400);
  }

  const sessionId = sessionIdValidation.data;

  try {
    const session = await fetchSessionForUser({
      sessionId,
      userId: authCheck.userId,
    });

    if (!session) {
      capturePromptEvent({
        event: 'session.load_not_found',
        distinctId,
        properties: {
          route: `/sessions/${sessionId}`,
          method: 'GET',
          sessionId,
          errorCode: 'SESSION_NOT_FOUND',
          durationMs: Date.now() - start,
        },
      });
      return c.json(formatErrorResponse('SESSION_NOT_FOUND', 'Writing session not found.'), 404);
    }

    capturePromptEvent({
      event: 'session.load_succeeded',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'GET',
        sessionId,
        storySparkHistoryId: session.storySparkHistoryId ?? null,
        hasContent: session.content !== null,
        hasCurrentEvaluation: session.currentEvaluationId !== null,
        durationMs: Date.now() - start,
      },
    });

    const response: { session: WritingSessionResponse } = {
      session: mapSessionToResponse(session),
    };

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error loading session.';

    capturePromptEvent({
      event: 'session.load_failure',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'GET',
        sessionId,
        errorCode: 'LOAD_FAILED',
        durationMs: Date.now() - start,
      },
    });

    logger.error('Failed to load writing session', {
      sessionId,
      error: message,
    });

    return c.json(formatErrorResponse('LOAD_FAILED', 'Failed to load writing session.'), 500);
  }
};

export const getLastSessionForStory = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();

  const rawStorySparkHistoryId = c.req.param('storySparkHistoryId') ?? '';
  const storySparkHistoryId = rawStorySparkHistoryId.trim();

  logger.info('GET /sessions/story/[storySparkHistoryId]/last - Request received', {
    storySparkHistoryId,
    distinctId,
  });

  if (storySparkHistoryId.length === 0) {
    capturePromptEvent({
      event: 'session.load_last_invalid',
      distinctId,
      properties: {
        route: '/sessions/story/:storySparkHistoryId/last',
        method: 'GET',
        storySparkHistoryId: rawStorySparkHistoryId,
        errorCode: 'INVALID_STORY_SPARK_HISTORY_ID',
      },
    });
    return c.json(
      formatErrorResponse(
        'INVALID_STORY_SPARK_HISTORY_ID',
        'storySparkHistoryId parameter is required.',
      ),
      400,
    );
  }

  try {
    const session = await fetchLastSessionForStory({
      storySparkHistoryId,
      userId: authCheck.userId,
    });

    if (!session) {
      capturePromptEvent({
        event: 'session.load_last_not_found',
        distinctId,
        properties: {
          route: `/sessions/story/${storySparkHistoryId}/last`,
          method: 'GET',
          storySparkHistoryId,
          errorCode: 'NO_SESSION_FOUND',
          durationMs: Date.now() - start,
        },
      });
      return c.json(
        formatErrorResponse('NO_SESSION_FOUND', 'No writing session found for this story.'),
        404,
      );
    }

    capturePromptEvent({
      event: 'session.load_last_succeeded',
      distinctId,
      properties: {
        route: `/sessions/story/${storySparkHistoryId}/last`,
        method: 'GET',
        storySparkHistoryId,
        sessionId: session.id,
        hasContent: session.content !== null,
        hasCurrentEvaluation: session.currentEvaluationId !== null,
        durationMs: Date.now() - start,
      },
    });

    const response: { session: WritingSessionResponse } = {
      session: mapSessionToResponse(session),
    };

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error loading last session.';

    capturePromptEvent({
      event: 'session.load_last_failure',
      distinctId,
      properties: {
        route: `/sessions/story/${storySparkHistoryId}/last`,
        method: 'GET',
        storySparkHistoryId,
        errorCode: 'LOAD_FAILED',
        durationMs: Date.now() - start,
      },
    });

    logger.error('Failed to load last writing session for story', {
      storySparkHistoryId,
      error: message,
    });

    return c.json(
      formatErrorResponse('LOAD_FAILED', 'Failed to load last writing session for story.'),
      500,
    );
  }
};

export const updateSession = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const start = Date.now();

  const rawSessionId = c.req.param('sessionId') ?? '';
  logger.info('PATCH /sessions/[sessionId] - Request received', {
    sessionId: rawSessionId,
    distinctId,
  });

  const sessionIdValidation = WritingSessionIdSchema.safeParse(rawSessionId);
  if (!sessionIdValidation.success) {
    const message = sessionIdValidation.error.issues[0]?.message ?? 'Invalid session id.';
    capturePromptEvent({
      event: 'session.save_invalid',
      distinctId,
      properties: {
        route: `/sessions/${rawSessionId}`,
        method: 'PATCH',
        sessionId: rawSessionId,
        errorCode: 'INVALID_SESSION_ID',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_ID', message), 400);
  }

  const sessionId = sessionIdValidation.data;

  let payload: unknown;
  try {
    payload = await c.req.json();
  } catch {
    capturePromptEvent({
      event: 'session.save_invalid',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = UpdateWritingSessionSchema.safeParse(payload);
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid session update payload.';
    capturePromptEvent({
      event: 'session.save_invalid',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        errorCode: 'INVALID_SESSION_UPDATE',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_UPDATE', message), 400);
  }

  const body = validation.data;

  const storySparkHistoryId =
    body.storySparkHistoryId === undefined ? undefined : (body.storySparkHistoryId ?? null);

  if (typeof storySparkHistoryId === 'string') {
    const history = await findStorySparkHistoryForUser({
      userId: authCheck.userId,
      storySparkHistoryId,
    });

    if (!history) {
      capturePromptEvent({
        event: 'session.save_invalid',
        distinctId,
        properties: {
          route: `/sessions/${sessionId}`,
          method: 'PATCH',
          sessionId,
          storySparkHistoryId,
          errorCode: 'STORY_SPARK_HISTORY_NOT_FOUND',
        },
      });
      return c.json(
        formatErrorResponse(
          'STORY_SPARK_HISTORY_NOT_FOUND',
          'Story spark history entry was not found for the current user.',
        ),
        404,
      );
    }
  }

  try {
    const session = await saveWritingSession({
      sessionId,
      userId: authCheck.userId,
      storySparkHistoryId,
      title: body.title,
      status: body.status,
      includePromptAdherence: body.includePromptAdherence,
      content:
        body.content === undefined ? undefined : (body.content as Prisma.InputJsonValue | null),
      plainText: body.plainText ?? undefined,
    });

    capturePromptEvent({
      event: 'session.save_succeeded',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        storySparkHistoryId: session.storySparkHistoryId ?? null,
        includePromptAdherence: session.includePromptAdherence,
        status: session.status,
        durationMs: Date.now() - start,
      },
    });

    const response: { session: WritingSessionResponse } = {
      session: mapSessionToResponse(session),
    };

    return c.json(response, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error during session save.';
    const errorCode = message === 'FORBIDDEN_SESSION_ACCESS' ? 'FORBIDDEN' : 'SESSION_SAVE_FAILED';

    capturePromptEvent({
      event: 'session.save_failed',
      distinctId,
      properties: {
        route: `/sessions/${sessionId}`,
        method: 'PATCH',
        sessionId,
        storySparkHistoryId,
        errorCode,
        durationMs: Date.now() - start,
      },
    });

    if (errorCode === 'FORBIDDEN') {
      return respondForbidden(c);
    }

    logger.error('Failed to persist writing session', {
      sessionId,
      error: message,
    });

    return c.json(
      formatErrorResponse('SESSION_SAVE_FAILED', 'Failed to persist writing session.'),
      500,
    );
  }
};

export const createSessionEvaluation = async (c: Context) => {
  const authCheck = ensureAuthenticated(c);
  if ('response' in authCheck) {
    return authCheck.response;
  }

  const distinctId = resolveDistinctId(c);
  const route = `/sessions/${c.req.param('sessionId') ?? ''}/evaluations`;
  const requestStart = Date.now();

  const rawSessionId = c.req.param('sessionId') ?? '';
  logger.info('POST /sessions/[sessionId]/evaluations - Request received', {
    sessionId: rawSessionId,
    distinctId,
  });

  const sessionIdValidation = WritingSessionIdSchema.safeParse(rawSessionId);
  if (!sessionIdValidation.success) {
    const message = sessionIdValidation.error.issues[0]?.message ?? 'Invalid session id.';
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        errorCode: 'INVALID_SESSION_ID',
      },
    });
    return c.json(formatErrorResponse('INVALID_SESSION_ID', message), 400);
  }

  const sessionId = sessionIdValidation.data;

  let payload: unknown;
  try {
    payload = await c.req.json();
  } catch {
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        errorCode: 'INVALID_JSON',
      },
    });
    return c.json(formatErrorResponse('INVALID_JSON', 'Request body must be valid JSON.'), 400);
  }

  const validation = EvaluateWritingSessionSchema.safeParse(payload ?? {});
  if (!validation.success) {
    const message = validation.error.issues[0]?.message ?? 'Invalid evaluation payload.';
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        errorCode: 'INVALID_EVALUATION_REQUEST',
      },
    });
    return c.json(formatErrorResponse('INVALID_EVALUATION_REQUEST', message), 400);
  }

  const session = await fetchSessionForUser({
    sessionId,
    userId: authCheck.userId,
  });

  if (!session) {
    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        errorCode: 'SESSION_NOT_FOUND',
      },
    });
    return c.json(formatErrorResponse('SESSION_NOT_FOUND', 'Writing session not found.'), 404);
  }

  let includePromptAdherence =
    validation.data.includePromptAdherence ?? session.includePromptAdherence;

  let promptContext: PromptContext | undefined;
  if (session.storySparkHistoryId) {
    const storySparkHistory = await findStorySparkHistoryForUser({
      userId: authCheck.userId,
      storySparkHistoryId: session.storySparkHistoryId,
    });
    if (storySparkHistory) {
      promptContext = buildStorySparkContext(storySparkHistory);
    }
  }

  // If includePromptAdherence is true but no promptContext exists, disable it
  if (includePromptAdherence && !promptContext) {
    includePromptAdherence = false;
  }

  const brainDump = {
    plainText: session.contentText ?? '',
    richText: session.content ?? null,
  };

  try {
    const adherenceResult = includePromptAdherence
      ? await requestPromptAdherence({
          sessionId,
          userId: authCheck.userId,
          includePromptAdherence,
          brainDump,
          promptContext,
        })
      : {
          promptAdherenceScore: null,
          breakdown: null,
          metadata: null,
          durationMs: null,
        };

    // Note: In the future, we could pass adherenceResult to nextSteps
    // for more contextual suggestions, but the API service wrapper
    // doesn't currently support this. The package supports it, so this
    // could be enhanced by adding adherenceResult parameter to NextStepsRequest.
    const nextStepsResult = await requestNextSteps({
      sessionId,
      userId: authCheck.userId,
      includePromptAdherence,
      brainDump,
      promptContext,
    });

    const evaluation = await recordWritingSessionEvaluation({
      sessionId,
      userId: authCheck.userId,
      includePromptAdherence,
      promptAdherenceScore: adherenceResult.promptAdherenceScore,
      breakdown: adherenceResult.breakdown as Prisma.InputJsonValue | null,
      nextSteps: nextStepsResult.nextSteps as Prisma.InputJsonValue | null,
      metadata: {
        adherence: adherenceResult.metadata,
        nextSteps: nextStepsResult.metadata,
      } as Prisma.InputJsonValue,
      durationMs:
        adherenceResult.durationMs !== null && nextStepsResult.durationMs !== null
          ? adherenceResult.durationMs + nextStepsResult.durationMs
          : (adherenceResult.durationMs ?? nextStepsResult.durationMs ?? null),
    });

    if (!evaluation) {
      capturePromptEvent({
        event: 'brainDump.evaluate.failure',
        distinctId,
        properties: {
          route,
          method: 'POST',
          sessionId,
          errorCode: 'SESSION_NOT_FOUND',
        },
      });
      return c.json(formatErrorResponse('SESSION_NOT_FOUND', 'Writing session not found.'), 404);
    }

    const updatedSession = await fetchSessionForUser({
      sessionId,
      userId: authCheck.userId,
    });

    const durationMs = Date.now() - requestStart;

    capturePromptEvent({
      event: 'brainDump.evaluate.success',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        storySparkHistoryId: updatedSession?.storySparkHistoryId ?? null,
        includePromptAdherence,
        promptAdherenceScore: evaluation.promptAdherenceScore ?? null,
        durationMs,
      },
    });

    const response: {
      evaluation: WritingSessionEvaluationResponse;
      session?: WritingSessionResponse;
    } = {
      evaluation: mapEvaluationToResponse(evaluation),
      ...(updatedSession ? { session: mapSessionToResponse(updatedSession) } : {}),
    };

    return c.json(response, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown evaluation failure.';

    capturePromptEvent({
      event: 'brainDump.evaluate.failure',
      distinctId,
      properties: {
        route,
        method: 'POST',
        sessionId,
        storySparkHistoryId: session.storySparkHistoryId ?? null,
        includePromptAdherence,
        errorCode: 'EVALUATION_FAILED',
        durationMs: Date.now() - requestStart,
      },
    });

    logger.error('Failed to evaluate writing session', {
      sessionId,
      error: message,
    });

    return c.json(
      formatErrorResponse('EVALUATION_FAILED', 'Writing session evaluation failed.'),
      502,
    );
  }
};
