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
import { useRouter, useSearchParams } from 'next/navigation';
import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';
import type { Content } from '@tiptap/react';

import { LoadingScene } from './loading-scene';
import { StoryForgeEditor, type StoryForgeEditorSnapshot } from './story-forge-editor';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import {
  generateSessionId,
  fetchSparkForHistory,
  fetchSession,
  fetchLastSessionForStory,
  resolvePlotPointLabel,
  resolveWorldLabel,
  type SparkLoadResult,
  type SessionLoadResult,
} from './story-forge/utils';
import { useAutosave } from './story-forge/hooks/useAutosave';

interface StoryForgeWorkspaceProps {
  readonly historyId?: string;
  readonly sessionId?: string;
}

export const StoryForgeWorkspace = ({
  historyId,
  sessionId: initialSessionId,
}: StoryForgeWorkspaceProps) => {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(initialSessionId ?? null);
  const [isLoadingLastSession, setIsLoadingLastSession] = useState(false);

  // Load last session for story if historyId is provided but no sessionId
  useEffect(() => {
    if (!currentSessionId && historyId && !isLoadingLastSession) {
      setIsLoadingLastSession(true);
      fetchLastSessionForStory(historyId)
        .then((result) => {
          if (result.session) {
            setCurrentSessionId(result.session.id);
            const params = new URLSearchParams(searchParams?.toString() ?? '');
            params.set('sessionId', result.session.id);
            params.set('historyId', historyId);
            router.replace(`/story-forge?${params.toString()}`, { scroll: false });
          } else {
            // No last session found, create a new one
            const newSessionId = generateSessionId();
            setCurrentSessionId(newSessionId);
            const params = new URLSearchParams(searchParams?.toString() ?? '');
            params.set('sessionId', newSessionId);
            params.set('historyId', historyId);
            router.replace(`/story-forge?${params.toString()}`, { scroll: false });
          }
        })
        .catch(() => {
          // On error, create a new session
          const newSessionId = generateSessionId();
          setCurrentSessionId(newSessionId);
          const params = new URLSearchParams(searchParams?.toString() ?? '');
          params.set('sessionId', newSessionId);
          if (historyId) {
            params.set('historyId', historyId);
          }
          router.replace(`/story-forge?${params.toString()}`, { scroll: false });
        })
        .finally(() => {
          setIsLoadingLastSession(false);
        });
    } else if (!currentSessionId && !historyId) {
      // No historyId, just generate a new sessionId
      const newSessionId = generateSessionId();
      setCurrentSessionId(newSessionId);
      const params = new URLSearchParams(searchParams?.toString() ?? '');
      params.set('sessionId', newSessionId);
      router.replace(`/story-forge?${params.toString()}`, { scroll: false });
    }
  }, [currentSessionId, historyId, router, searchParams, isLoadingLastSession]);

  const sparkResource = useMemo(() => fetchSparkForHistory(historyId), [historyId]);
  const sessionResource = useMemo(
    () =>
      currentSessionId
        ? fetchSession(currentSessionId)
        : Promise.resolve({ session: null, error: null }),
    [currentSessionId],
  );

  return (
    <Suspense fallback={<LoadingScene label="Setting the forge..." />}>
      <StoryForgeWorkspaceBody
        historyId={historyId}
        sessionId={currentSessionId}
        sparkResource={sparkResource}
        sessionResource={sessionResource}
      />
    </Suspense>
  );
};

interface StoryForgeWorkspaceBodyProps {
  readonly historyId?: string;
  readonly sessionId: string | null;
  readonly sparkResource: Promise<SparkLoadResult>;
  readonly sessionResource: Promise<SessionLoadResult>;
}

const StoryForgeWorkspaceBody = ({
  historyId,
  sessionId,
  sparkResource,
  sessionResource,
}: StoryForgeWorkspaceBodyProps) => {
  const router = useRouter();
  const posthog = usePostHog();
  const editorStartedRef = useRef(false);
  const { entry: spark, error: sparkError } = use(sparkResource);
  const { session, error: sessionError } = use(sessionResource);
  const [editorSnapshot, setEditorSnapshot] = useState<StoryForgeEditorSnapshot | null>(null);
  const [initialContent, setInitialContent] = useState<Content | undefined>(undefined);
  const [isRouting, startRoutingTransition] = useTransition();

  // Hydrate editor with session content on load
  useEffect(() => {
    if (session?.content && typeof session.content === 'object') {
      setInitialContent(session.content as Content);
    }
  }, [session]);

  const track = useCallback(
    (eventName: string, properties?: Properties, options?: CaptureOptions) => {
      if (!posthog) {
        return;
      }
      posthog.capture(eventName, properties, options);
    },
    [posthog],
  );

  const {
    state: autosaveState,
    scheduleAutosave,
    retrySave,
  } = useAutosave({
    sessionId,
    historyId,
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

      if (!editorStartedRef.current && snapshot.characterCount > 0) {
        editorStartedRef.current = true;
        if (spark) {
          track('story_forge.editor.started', {
            history_id: spark.id,
            character_count: snapshot.characterCount,
          });
        }
      }

      // Schedule autosave
      if (sessionId) {
        scheduleAutosave(snapshot);
      }
    },
    [spark, track, sessionId, scheduleAutosave],
  );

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

  return (
    <div className="space-y-6 xl:grid xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)] xl:items-start xl:gap-8 xl:space-y-0">
      <Card className="space-y-0">
        <CardHeader className="space-y-3">
          <div className="space-y-1">
            <CardTitle className="text-base">Spark context</CardTitle>
            <CardDescription>{sparkContextDescription}</CardDescription>
          </div>
        </CardHeader>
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
      </Card>

      <div className="space-y-4 xl:col-start-2">
        <Card>
          <CardHeader className="space-y-2">
            <CardTitle className="text-base">Story Forge drafting</CardTitle>
            <CardDescription>
              {spark
                ? 'What do you immediately feel about the spark? Pour out a quick brain dump—no editing, just momentum.'
                : 'Capture whatever is on your mind. Free-write until the next spark arrives.'}
            </CardDescription>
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
        <StoryForgeEditor
          initialContent={initialContent}
          onUpdate={handleEditorUpdate}
          placeholder={placeholder}
          statusMessage={statusMessage}
          footerSlot={
            <div className="flex items-center gap-2">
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
          }
        />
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
