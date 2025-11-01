'use client';

import {
  Suspense,
  useEffect,
  use,
  useCallback,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';
import type { Content } from '@tiptap/react';

import type { WritingSessionEvaluationResponse } from '@writers-block/api/src/sessions/types';

import { MIN_DRAFT_LENGTH } from './story-forge/constants';
import type { NextStepSuggestion } from './story-forge/evaluation-types';

import { LoadingScene } from './loading-scene';
import { Skeleton } from './ui/skeleton';
import { StoryForgeEditor, type StoryForgeEditorSnapshot } from './story-forge-editor';
import { EvaluationResults } from './story-forge/evaluation-results';
import { useAutosave } from './story-forge/hooks/useAutosave';
import {
  generateSessionId,
  fetchSparkForHistory,
  fetchSession,
  fetchLastSessionForStory,
  evaluateSession,
  resolvePlotPointLabel,
  resolveWorldLabel,
  type SparkLoadResult,
  type SessionLoadResult,
} from './story-forge/utils';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './ui/collapsible';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StoryForgeWorkspaceProps {
  readonly historyId?: string;
  readonly sessionId?: string;
}

const buildStoryForgePath = (historyId?: string, sessionId?: string): Route => {
  if (historyId && sessionId) {
    return `/story-forge/spark/${encodeURIComponent(historyId)}/${encodeURIComponent(sessionId)}` as Route;
  }
  if (historyId) {
    return `/story-forge/spark/${encodeURIComponent(historyId)}` as Route;
  }
  if (sessionId) {
    return `/story-forge/session/${encodeURIComponent(sessionId)}` as Route;
  }
  return '/story-forge' as Route;
};

export const StoryForgeWorkspace = ({
  historyId,
  sessionId: initialSessionId,
}: StoryForgeWorkspaceProps) => {
  const router = useRouter();
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(initialSessionId ?? null);
  const [isLoadingLastSession, setIsLoadingLastSession] = useState(false);

  // Sync currentSessionId with initialSessionId when it changes (from route params)
  useEffect(() => {
    if (initialSessionId !== undefined && initialSessionId !== currentSessionId) {
      setCurrentSessionId(initialSessionId);
    }
  }, [initialSessionId, currentSessionId]);

  // Load last session for story if historyId is provided but no sessionId
  // Don't load if initialSessionId is already provided (user navigated directly to a session)
  // Only load existing sessions, don't create new ones until user starts writing
  useEffect(() => {
    if (!initialSessionId && !currentSessionId && historyId && !isLoadingLastSession) {
      setIsLoadingLastSession(true);
      fetchLastSessionForStory(historyId)
        .then((result) => {
          if (result.session) {
            // Found existing session, use it and update URL
            setCurrentSessionId(result.session.id);
            router.replace(buildStoryForgePath(historyId, result.session.id), { scroll: false });
          }
          // If no session found, don't create one yet - wait until user starts writing
        })
        .catch(() => {
          // On error, don't create session - will be created when user writes
        })
        .finally(() => {
          setIsLoadingLastSession(false);
        });
    }
    // Don't create sessions for standalone mode either - wait until user writes
  }, [initialSessionId, currentSessionId, historyId, router, isLoadingLastSession]);

  const sparkResource = useMemo(() => fetchSparkForHistory(historyId), [historyId]);

  // Use initialSessionId if provided, otherwise use currentSessionId
  // This ensures session loads immediately when navigating to a session URL
  // Also ensure currentSessionId is set when initialSessionId is provided
  const effectiveSessionId = initialSessionId ?? currentSessionId;

  // Create session resource - this will fetch the session immediately if sessionId is in URL
  const sessionResource = useMemo(
    () => {
      const sessionIdToFetch = effectiveSessionId;
      if (sessionIdToFetch) {
        return fetchSession(sessionIdToFetch);
      }
      return Promise.resolve({ session: null, error: null });
    },
    [effectiveSessionId],
  );

  return (
    <Suspense
      fallback={
        <div className="flex min-h-0 flex-col gap-4 sm:gap-6 xl:grid xl:grid-cols-[minmax(0,260px)_minmax(0,1fr)] xl:gap-8 xl:min-h-[calc(100vh-12rem)]">
          <div className="xl:sticky xl:top-8 xl:self-start">
            <Card>
              <CardHeader>
                <Skeleton className="h-5 w-32 mb-2" />
                <Skeleton className="h-4 w-48" />
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-20 w-full" />
                </div>
              </CardContent>
            </Card>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
            <Card className="flex-shrink-0">
              <CardHeader>
                <Skeleton className="h-5 w-40 mb-2" />
                <Skeleton className="h-4 w-full max-w-md" />
              </CardHeader>
            </Card>
            <div className="flex min-h-0 flex-1 flex-col">
              <Card>
                <CardHeader>
                  <Skeleton className="h-10 w-full mb-4" />
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-5/6" />
                  </div>
                </CardContent>
              </Card>
            </div>
            <div className="flex-shrink-0">
              <Card>
                <CardHeader>
                  <Skeleton className="h-5 w-32 mb-2" />
                  <Skeleton className="h-4 w-full max-w-sm" />
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      }
    >
      <StoryForgeWorkspaceBody
        historyId={historyId}
        sessionId={effectiveSessionId}
        setCurrentSessionId={setCurrentSessionId}
        sparkResource={sparkResource}
        sessionResource={sessionResource}
      />
    </Suspense>
  );
};

interface StoryForgeWorkspaceBodyProps {
  readonly historyId?: string;
  readonly sessionId: string | null;
  readonly setCurrentSessionId: (sessionId: string) => void;
  readonly sparkResource: Promise<SparkLoadResult>;
  readonly sessionResource: Promise<SessionLoadResult>;
}

const StoryForgeWorkspaceBody = ({
  historyId,
  sessionId: sessionIdProp,
  setCurrentSessionId,
  sparkResource,
  sessionResource,
}: StoryForgeWorkspaceBodyProps) => {
  const router = useRouter();
  const posthog = usePostHog();
  const editorStartedRef = useRef(false);
  const { entry: spark, error: sparkError } = use(sparkResource);
  const { session, error: sessionError } = use(sessionResource);

  // Use sessionId from props, but prefer session ID from loaded session if available
  // This ensures we persist to the same session that was loaded
  const sessionId = session?.id ?? sessionIdProp;

  // Update parent when session loads with its ID
  useEffect(() => {
    if (session?.id && session.id !== sessionIdProp) {
      setCurrentSessionId(session.id);
      const newPath = buildStoryForgePath(historyId, session.id);
      router.replace(newPath, { scroll: false });
    }
  }, [session?.id, sessionIdProp, historyId, router, setCurrentSessionId]);

  const [editorSnapshot, setEditorSnapshot] = useState<StoryForgeEditorSnapshot | null>(null);
  const [initialContent, setInitialContent] = useState<Content | undefined>(undefined);
  const [isRouting, startRoutingTransition] = useTransition();
  const [includePromptAdherence, setIncludePromptAdherence] = useState<boolean>(
    spark ? (session?.includePromptAdherence ?? true) : false,
  );
  const [sessionTitle, setSessionTitle] = useState<string>(
    spark?.storySpark.title ?? session?.title ?? '',
  );
  const [currentEvaluation, setCurrentEvaluation] =
    useState<WritingSessionEvaluationResponse | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [evaluationError, setEvaluationError] = useState<string | null>(null);
  const [isUpdatingAdherence, setIsUpdatingAdherence] = useState(false);
  const [adherenceError, setAdherenceError] = useState<string | null>(null);
  const [isSparkContextOpen, setIsSparkContextOpen] = useState(false);

  // Hydrate editor with session content on load
  useEffect(() => {
    if (session?.content && typeof session.content === 'object') {
      setInitialContent(session.content as Content);
    } else if (session === null && sessionId) {
      // If session is explicitly null (not loading), reset initial content
      // This handles the case where we're loading a new session
      setInitialContent(undefined);
    }
  }, [session, sessionId]);

  useEffect(() => {
    if (spark) {
      setIncludePromptAdherence(session?.includePromptAdherence ?? true);
      setSessionTitle(spark.storySpark.title ?? session?.title ?? '');
    } else {
      setIncludePromptAdherence(false);
      setSessionTitle(session?.title ?? '');
    }
    setCurrentEvaluation(session?.currentEvaluation ?? null);
    setEvaluationError(null);
  }, [session, spark]);

  const track = useCallback(
    (eventName: string, properties?: Properties, options?: CaptureOptions) => {
      if (!posthog) {
        return;
      }
      posthog.capture(eventName, properties, options);
    },
    [posthog],
  );

  // Track sessionId for autosave - prefer loaded session's ID, otherwise use prop
  // This ensures we persist to the same session that was loaded
  const autosaveSessionId = session?.id ?? sessionId;

  const {
    state: autosaveState,
    scheduleAutosave,
    retrySave,
    forceSave,
  } = useAutosave({
    sessionId: autosaveSessionId ?? null,
    historyId,
    title: sessionTitle,
    initialSavedAt: session?.updatedAt ? new Date(session.updatedAt) : null,
    initialContent:
      session?.content && typeof session.content === 'object'
        ? (session.content as StoryForgeEditorSnapshot['json'])
        : null,
    onTrack: track,
  });

  const handleEditorUpdate = useCallback(
    (snapshot: StoryForgeEditorSnapshot) => {
      setEditorSnapshot(snapshot);

      // Create session ID when user starts writing if one doesn't exist
      if (!sessionId && snapshot.characterCount > 0) {
        const newSessionId = generateSessionId();
        setCurrentSessionId(newSessionId);
        const newPath = buildStoryForgePath(historyId, newSessionId);
        router.replace(newPath, { scroll: false });
        // Note: The autosave will work on next render when sessionId prop updates
        // For this render, we'll skip autosave since we don't have a session ID yet
        return;
      }

      if (!editorStartedRef.current && snapshot.characterCount > 0) {
        editorStartedRef.current = true;
        if (spark) {
          track('story_forge.editor.started', {
            history_id: spark.id,
            character_count: snapshot.characterCount,
          });
        }
      }

      // Schedule autosave only if we have a session ID
      // This will use the loaded session's ID or the prop sessionId
      if (sessionId) {
        scheduleAutosave(snapshot);
      }
    },
    [spark, track, sessionId, historyId, router, scheduleAutosave, setCurrentSessionId],
  );

  // Save title when it changes (only if we have a session and content)
  useEffect(() => {
    if (!sessionId) {
      return;
    }
    // Only save title if we have content - never save empty sessions
    if (editorSnapshot && editorSnapshot.characterCount > 0 && editorSnapshot.text.trim().length > 0) {
      scheduleAutosave(editorSnapshot);
    } else if (session?.content && session.plainText && session.plainText.trim().length > 0) {
      // Use existing session content if available and not empty
      const sessionSnapshot: StoryForgeEditorSnapshot = {
        json: session.content as StoryForgeEditorSnapshot['json'],
        text: session.plainText,
        html: '',
        characterCount: session.plainText.length,
      };
      scheduleAutosave(sessionSnapshot);
    }
    // If no content, don't save title changes - wait until user adds content
  }, [sessionTitle, sessionId, editorSnapshot, session, scheduleAutosave]);

  const statusMessage = useMemo(() => {
    if (autosaveState.isSaving) {
      return 'Saving...';
    }
    if (autosaveState.saveError) {
      return 'Failed to save. Click to retry.';
    }
    if (autosaveState.savedAt) {
      const timeAgo = Math.floor((Date.now() - autosaveState.savedAt.getTime()) / 1000);
      if (timeAgo < 60) {
        return `Saved ${timeAgo} second${timeAgo !== 1 ? 's' : ''} ago`;
      }
      const minutesAgo = Math.floor(timeAgo / 60);
      if (minutesAgo < 60) {
        return `Saved ${minutesAgo} minute${minutesAgo !== 1 ? 's' : ''} ago`;
      }
      return `Saved at ${autosaveState.savedAt.toLocaleTimeString()}`;
    }
    if (editorSnapshot && editorSnapshot.characterCount > 0) {
      return `Draft length: ${editorSnapshot.characterCount.toLocaleString()} characters`;
    }
    if (spark) {
      return `Brain dump inspired by "${spark.storySpark.title ?? 'your spark'}"`;
    }
    return 'Brain dump whatever arrives first';
  }, [editorSnapshot, spark, autosaveState]);

  const placeholder = useMemo(() => {
    if (
      spark &&
      typeof spark.storySpark.hint === 'string' &&
      spark.storySpark.hint.trim().length > 0
    ) {
      return spark.storySpark.hint;
    }

    return spark
      ? 'What do you immediately feel about the spark? Let your thoughts spill onto the page.'
      : 'What do you immediately feel right now? Empty your head without editing.';
  }, [spark]);

  const handleBrowseSparks = useCallback(() => {
    startRoutingTransition(() => {
      router.push('/story-spark');
    });
  }, [router, startRoutingTransition]);

  const sparkContextDescription = useMemo(
    () =>
      spark
        ? 'Keep this close as you unpack your first reactions.'
        : 'No spark selected yet—start drafting anyway or jump back to the spark generator.',
    [spark],
  );

  // Use session plainText for character count if available and editorSnapshot is null (on initial load)
  const characterCount = useMemo(() => {
    if (editorSnapshot?.characterCount !== undefined && editorSnapshot.characterCount !== null) {
      return editorSnapshot.characterCount;
    }
    return session?.plainText?.length ?? 0;
  }, [editorSnapshot?.characterCount, session?.plainText?.length]);

  const remainingCharacters = Math.max(0, MIN_DRAFT_LENGTH - characterCount);
  const evaluationButtonDisabled = characterCount < MIN_DRAFT_LENGTH;

  const handleIncludePromptAdherenceChange = useCallback(
    async (nextValue: boolean) => {
      if (nextValue === includePromptAdherence) {
        return;
      }

      const previousValue = includePromptAdherence;
      setIncludePromptAdherence(nextValue);
      setAdherenceError(null);
      setIsUpdatingAdherence(true);

      const eventProperties = {
        sessionId,
        include_prompt_adherence: nextValue,
      } as const;

      if (!sessionId) {
        setIsUpdatingAdherence(false);
        track('story_forge.adherence.toggle', {
          ...eventProperties,
          status: 'local',
        });
        return;
      }

      try {
        const response = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'PATCH',
          credentials: 'include',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ includePromptAdherence: nextValue }),
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            error?: { message?: string };
          } | null;
          const message =
            typeof body === 'object' && body !== null && 'error' in body
              ? String(body.error?.message ?? 'Failed to update preference.')
              : `Failed to update preference (${response.status})`;
          setIncludePromptAdherence(previousValue);
          setAdherenceError(message);
          track('story_forge.adherence.toggle', {
            ...eventProperties,
            status: 'failure',
            status_code: response.status,
          });
        } else {
          setAdherenceError(null);
          track('story_forge.adherence.toggle', {
            ...eventProperties,
            status: 'success',
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Failed to update preference.';
        setIncludePromptAdherence(previousValue);
        setAdherenceError(message);
        track('story_forge.adherence.toggle', {
          ...eventProperties,
          status: 'failure',
          error: message,
        });
      } finally {
        setIsUpdatingAdherence(false);
      }
    },
    [includePromptAdherence, sessionId, track],
  );

  const handleEvaluate = useCallback(async () => {
    if (!sessionId) {
      return;
    }

    if (characterCount < MIN_DRAFT_LENGTH) {
      setEvaluationError(
        `Add at least ${remainingCharacters} more character${remainingCharacters === 1 ? '' : 's'} before evaluating.`,
      );
      return;
    }

    setIsEvaluating(true);
    setEvaluationError(null);

    track('story_forge.evaluate.started', {
      sessionId,
      include_prompt_adherence: includePromptAdherence,
      character_count: characterCount,
    });

    try {
      // Force save current editor content before evaluating to ensure
      // the evaluation uses the latest draft, not just what's been persisted
      if (editorSnapshot) {
        await forceSave(editorSnapshot);
      }

      const result = await evaluateSession(sessionId, {
        includePromptAdherence,
      });

      setCurrentEvaluation(result.evaluation);
      if (result.session) {
        setIncludePromptAdherence(result.session.includePromptAdherence);
      }

      const durationMs =
        typeof result.evaluation.durationMs === 'number' ? result.evaluation.durationMs : null;

      track('story_forge.evaluate.success', {
        sessionId,
        include_prompt_adherence: includePromptAdherence,
        prompt_adherence_score: result.evaluation.promptAdherenceScore ?? null,
        duration_ms: durationMs,
        has_breakdown: Boolean(result.evaluation.breakdown),
        next_steps_count: Array.isArray(result.evaluation.nextSteps)
          ? result.evaluation.nextSteps.length
          : 0,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Evaluation failed.';
      setEvaluationError(message);

      const status =
        error && typeof error === 'object' && 'status' in error
          ? ((error as { status?: number }).status ?? null)
          : null;
      const payload =
        error && typeof error === 'object' && 'payload' in error
          ? ((error as { payload?: unknown }).payload ?? null)
          : null;
      const errorCode =
        payload && typeof payload === 'object' && payload && 'error' in payload
          ? ((payload as { error?: { code?: string } }).error?.code ?? null)
          : null;

      track('story_forge.evaluate.failure', {
        sessionId,
        include_prompt_adherence: includePromptAdherence,
        status,
        error_code: errorCode,
      });
    } finally {
      setIsEvaluating(false);
    }
  }, [characterCount, includePromptAdherence, remainingCharacters, sessionId, track, editorSnapshot, forceSave]);

  const handleSuggestionClick = useCallback(
    (suggestion: NextStepSuggestion) => {
      if (!sessionId) {
        return;
      }

      track('story_forge.suggestion.click', {
        sessionId,
        bucket: suggestion.bucket,
        tip: suggestion.tip,
      });
    },
    [sessionId, track],
  );

  return (
    <div className="flex min-h-0 flex-col gap-4 sm:gap-6 xl:grid xl:grid-cols-[minmax(0,260px)_minmax(0,1fr)] xl:gap-8 xl:min-h-[calc(100vh-12rem)]">
      {/* Spark Context - Collapsible on mobile, sidebar on desktop */}
      <div className="xl:sticky xl:top-8 xl:self-start">
        <Collapsible open={isSparkContextOpen} onOpenChange={setIsSparkContextOpen} className="xl:block">
          <Card className="space-y-0 xl:block">
            <CollapsibleTrigger asChild className="xl:pointer-events-none xl:cursor-default">
              <CardHeader className="space-y-3 xl:pointer-events-auto">
                <div className="flex items-center justify-between xl:block">
                  <div className="space-y-1">
                    <CardTitle className="text-base">Spark context</CardTitle>
                    <CardDescription className="xl:block">{sparkContextDescription}</CardDescription>
                  </div>
                  <div className="xl:hidden">
                    {isSparkContextOpen ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </div>
                </div>
              </CardHeader>
            </CollapsibleTrigger>
            <CollapsibleContent className="xl:!mt-0 xl:!border-0 xl:!bg-transparent xl:!p-0">
              <CardContent className="space-y-5">
                {spark ? (
                  <>
                    <div className="space-y-4">
                      <p className="font-display text-xl leading-tight text-foreground">
                        {spark.storySpark.title ?? 'Untitled spark'}
                      </p>
                      <p className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm leading-relaxed text-foreground/90">
                        {spark.storySpark.body ??
                          spark.storySpark.title ??
                          'Take this spark anywhere you like.'}
                      </p>
                      {spark.storySpark.hint ? (
                        <div className="space-y-2 rounded-lg border border-border/60 bg-muted/20 p-4 text-sm text-foreground/80">
                          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Spark hint
                          </p>
                          <p className="italic text-foreground/75">{spark.storySpark.hint}</p>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <div className="space-y-3 text-sm text-foreground/70">
                    <p>
                      No spark selected yet. Draft how you feel right now or open the generator when you
                      need one.
                    </p>
                    {sparkError ? (
                      <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                        {sparkError}
                      </p>
                    ) : null}
                    {sessionError ? (
                      <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                        {sessionError}
                      </p>
                    ) : null}
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isRouting}
                      onClick={handleBrowseSparks}
                    >
                      Browse story sparks
                    </Button>
                  </div>
                )}
              </CardContent>
            </CollapsibleContent>
          </Card>
        </Collapsible>
      </div>

      {/* Main Content - Editor and Evaluation */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden">
        <Card className="flex-shrink-0">
          <CardHeader className="space-y-2">
            <CardTitle className="text-base">Story Forge drafting</CardTitle>
            <CardDescription>
              {spark
                ? 'What do you immediately feel about the spark? Pour out a quick brain dump—no editing, just momentum.'
                : 'Capture whatever is on your mind. Free-write until the next spark arrives.'}
            </CardDescription>
            <div className="space-y-1 pt-2">
              <label htmlFor="session-title" className="text-xs font-medium text-muted-foreground">
                Session title
              </label>
              <Input
                id="session-title"
                value={sessionTitle}
                onChange={(e) => {
                  setSessionTitle(e.target.value);
                }}
                disabled={!!spark}
                placeholder={spark ? 'Using spark title' : 'Untitled Session'}
                className="text-sm"
              />
            </div>
          </CardHeader>
          {spark ? (
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <ContextBox
                label="Genre"
                value={spark.genre.name}
                description={spark.genre.description}
              />
              <ContextBox
                label="Plot point"
                value={resolvePlotPointLabel(spark.plotPoint)}
                description={spark.plotPoint.premise}
              />
              <ContextBox
                label="World setting"
                value={resolveWorldLabel(spark.worldSetting)}
                description={spark.worldSetting.description}
              />
            </CardContent>
          ) : null}
        </Card>
        <div className="flex min-h-0 flex-1 flex-col">
          <StoryForgeEditor
            initialContent={initialContent}
            onUpdate={handleEditorUpdate}
            placeholder={placeholder}
            statusMessage={statusMessage}
            className="flex-1 min-h-0 max-h-[60vh] sm:max-h-none"
            footerSlot={
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {autosaveState.saveError ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto px-2 py-1 text-xs"
                    onClick={retrySave}
                  >
                    Retry save
                  </Button>
                ) : null}
                {spark ? (
                  <span className="text-xs text-muted-foreground">
                    Spark created {new Date(spark.createdAt).toLocaleString()}
                  </span>
                ) : null}
              </div>
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                {spark ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={includePromptAdherence}
                      aria-label="Include prompt alignment"
                      className={cn(
                        'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition',
                        includePromptAdherence
                          ? 'border-primary bg-primary/80'
                          : 'border-border bg-muted',
                        (isUpdatingAdherence || isEvaluating) && 'cursor-not-allowed opacity-60',
                      )}
                      disabled={isUpdatingAdherence || isEvaluating}
                      onClick={() => {
                        void handleIncludePromptAdherenceChange(!includePromptAdherence);
                      }}
                    >
                      <span
                        aria-hidden
                        className={cn(
                          'ml-1 inline-block h-4 w-4 rounded-full bg-background transition-transform',
                          includePromptAdherence ? 'translate-x-5' : 'translate-x-0',
                        )}
                      />
                    </button>
                    <span className="text-xs text-muted-foreground">Include prompt alignment</span>
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  disabled={evaluationButtonDisabled}
                  onClick={() => {
                    void handleEvaluate();
                  }}
                >
                  {isEvaluating ? 'Evaluating…' : 'Evaluate'}
                </Button>
              </div>
              {characterCount < MIN_DRAFT_LENGTH ? (
                <span className="text-xs text-muted-foreground">
                  Add {remainingCharacters} more character
                  {remainingCharacters === 1 ? '' : 's'} to unlock evaluation.
                </span>
              ) : null}
              {adherenceError ? (
                <span className="text-xs text-destructive">{adherenceError}</span>
              ) : null}
            </div>
          }
          />
        </div>
        <div className="flex-shrink-0">
          <EvaluationResults
            evaluation={currentEvaluation}
            includePromptAdherence={includePromptAdherence}
            isLoading={isEvaluating}
            error={evaluationError}
            onSuggestionClick={handleSuggestionClick}
          />
        </div>
      </div>
    </div>
  );
};

interface ContextDetailProps {
  readonly label: string;
  readonly value: string;
  readonly description?: string | null;
}

function ContextDetail({ description, label, value }: ContextDetailProps) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground">{value}</p>
      {description ? <p className="text-xs text-muted-foreground/80">{description}</p> : null}
    </div>
  );
}

const ContextBox = ({ label, value, description }: ContextDetailProps) => (
  <div className="flex h-full flex-col justify-between rounded-lg border border-border/60 bg-muted/30 p-3 text-sm text-foreground/80">
    <ContextDetail label={label} value={value} description={description} />
  </div>
);
ContextBox.displayName = 'ContextBox';
