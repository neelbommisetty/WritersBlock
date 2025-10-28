'use client';

import { Suspense, use, useCallback, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

import type { StorySparkHistoryEntry } from '@writers-block/api/src/storySparkHistory/types';

import { LoadingScene } from './loading-scene';
import { StoryForgeEditor, type StoryForgeEditorSnapshot } from './story-forge-editor';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';

interface StoryForgeWorkspaceProps {
  readonly historyId?: string;
}

type SparkLoadResult = {
  readonly entry: StorySparkHistoryEntry | null;
  readonly error: string | null;
};

const fetchSparkForHistory = async (historyId?: string): Promise<SparkLoadResult> => {
  if (!historyId) {
    console.info('[story-forge] No historyId provided; skipping spark fetch');
    return { entry: null, error: null };
  }

  if (typeof window === 'undefined') {
    return { entry: null, error: null };
  }

  const storageKey = `writersblock:story-forge:spark:${historyId}`;

  try {
    const cached = window.sessionStorage.getItem(storageKey);
    if (cached) {
      console.info('[story-forge] Hydrating spark from session storage', { historyId });
      return { entry: JSON.parse(cached) as StorySparkHistoryEntry, error: null };
    }
  } catch (storageError) {
    console.warn('[story-forge] Failed to parse cached spark', storageError);
  }

  console.info('[story-forge] Fetching spark via API', { historyId });

  const response = await fetch(`/api/story-sparks/history/${encodeURIComponent(historyId)}`, {
    credentials: 'include',
    cache: 'no-store',
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const message =
      typeof payload === 'object' && payload !== null && 'error' in payload
        ? String((payload as { error?: { message?: string } }).error?.message ?? 'Unable to load story spark.')
        : `Unable to load story spark (${response.status})`;

    if (response.status === 404) {
      return { entry: null, error: message };
    }

    console.error('[story-forge] Spark fetch failed', {
      historyId,
      status: response.status,
      message,
    });
    throw new Error(message);
  }

  const entry =
    payload && typeof payload === 'object' && 'storySpark' in payload
      ? ((payload as { storySpark: StorySparkHistoryEntry }).storySpark ?? null)
      : null;

  if (entry) {
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(entry));
    } catch (storageError) {
      console.warn('[story-forge] Failed to cache spark in session storage', storageError);
    }
  }

  return { entry, error: null };
};

export const StoryForgeWorkspace = ({ historyId }: StoryForgeWorkspaceProps) => {
  const resource = useMemo(() => fetchSparkForHistory(historyId), [historyId]);

  return (
    <Suspense fallback={<LoadingScene label="Setting the forge..." />}>
      <StoryForgeWorkspaceBody historyId={historyId} resource={resource} />
    </Suspense>
  );
};

interface StoryForgeWorkspaceBodyProps extends StoryForgeWorkspaceProps {
  readonly resource: Promise<SparkLoadResult>;
}

const StoryForgeWorkspaceBody = ({ historyId, resource }: StoryForgeWorkspaceBodyProps) => {
  const router = useRouter();
  const posthog = usePostHog();
  const editorStartedRef = useRef(false);
  const { entry: spark, error } = use(resource);
  const [editorSnapshot, setEditorSnapshot] = useState<StoryForgeEditorSnapshot | null>(null);
  const [isRouting, startRoutingTransition] = useTransition();

  const track = useCallback(
    (eventName: string, properties?: Properties, options?: CaptureOptions) => {
      if (!posthog) {
        return;
      }
      posthog.capture(eventName, properties, options);
    },
    [posthog],
  );

  const handleEditorUpdate = useCallback(
    (snapshot: StoryForgeEditorSnapshot) => {
      setEditorSnapshot(snapshot);
      if (!spark) {
        return;
      }
      if (!editorStartedRef.current && snapshot.characterCount > 0) {
        editorStartedRef.current = true;
        track('story_forge.editor.started', {
          history_id: spark.id,
          character_count: snapshot.characterCount,
        });
      }
    },
    [spark, track],
  );

  const statusMessage = useMemo(() => {
    if (editorSnapshot && editorSnapshot.characterCount > 0) {
      return `Draft length: ${editorSnapshot.characterCount.toLocaleString()} characters`;
    }
    if (spark) {
      return `Brain dump inspired by "${spark.storySpark.title ?? 'your spark'}"`;
    }
    return 'Brain dump whatever arrives first';
  }, [editorSnapshot, spark]);

  const placeholder = useMemo(() => {
    if (spark && typeof spark.storySpark.hint === 'string' && spark.storySpark.hint.trim().length > 0) {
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
          {/* Removed badges */}
        </CardHeader>
        <CardContent className="space-y-5">
          {spark ? (
            <>
              <div className="space-y-4">
                <p className="font-display text-xl leading-tight text-foreground">
                  {spark.storySpark.title ?? 'Untitled spark'}
                </p>
                <p className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm leading-relaxed text-foreground/90">
                  {spark.storySpark.body ?? spark.storySpark.title ?? 'Take this spark anywhere you like.'}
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
              <p>No spark selected yet. Draft how you feel right now or open the generator when you need one.</p>
              {error ? (
                <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              ) : null}
              <Button type="button" variant="outline" disabled={isRouting} onClick={handleBrowseSparks}>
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
          onUpdate={handleEditorUpdate}
          placeholder={placeholder}
          statusMessage={statusMessage}
          footerSlot={
            spark ? (
              <span className="text-xs text-muted-foreground">
                Spark created {new Date(spark.createdAt).toLocaleString()}
              </span>
            ) : null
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

const resolvePlotPointLabel = (plotPoint: StorySparkHistoryEntry['plotPoint']) =>
  plotPoint.name ?? plotPoint.id;

const resolveWorldLabel = (world: StorySparkHistoryEntry['worldSetting']) =>
  world.name ?? world.id ?? 'Unknown setting';

function ContextDetail({ description, label, value }: ContextDetailProps) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm text-foreground">{value}</p>
      {description ? <p className="text-xs text-muted-foreground/80">{description}</p> : null}
    </div>
  );
}

interface ContextBoxProps extends ContextDetailProps {}

const ContextBox = ({ label, value, description }: ContextBoxProps) => (
  <div className="flex h-full flex-col justify-between rounded-lg border border-border/60 bg-muted/30 p-3 text-sm text-foreground/80">
    <ContextDetail label={label} value={value} description={description} />
  </div>
);
ContextBox.displayName = 'ContextBox';
