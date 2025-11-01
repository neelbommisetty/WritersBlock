'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCcw, FileText } from 'lucide-react';

import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { LoadingScene } from './loading-scene';
import { Skeleton } from './ui/skeleton';
import { cn } from '@/lib/utils';

interface WritingSession {
  id: string;
  storySparkHistoryId: string | null;
  title: string | null;
  status: string;
  includePromptAdherence: boolean;
  content: unknown;
  plainText: string | null;
  currentEvaluationId: string | null;
  currentEvaluation: unknown | null;
  createdAt: string;
  updatedAt: string;
}

interface WritingSessionsListResponse {
  sessions: WritingSession[];
  total: number;
}

const STATUS_BADGE_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
  IN_PROGRESS: 'default',
  COMPLETED: 'secondary',
  ARCHIVED: 'outline',
} as const;

export const WritingSessionHistory = () => {
  const [sessions, setSessions] = useState<WritingSession[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const posthog = usePostHog();
  const router = useRouter();

  const track = useCallback(
    (eventName: string, properties?: Properties, options?: CaptureOptions) => {
      if (!posthog) {
        return;
      }

      posthog.capture(eventName, properties, options);
    },
    [posthog],
  );

  const captureException = useCallback(
    (error: unknown, additionalProperties?: Properties) => {
      if (!posthog) {
        return;
      }

      posthog.captureException(error, additionalProperties);
    },
    [posthog],
  );

  const loadSessions = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/sessions', {
        credentials: 'include',
        cache: 'no-store',
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        const message =
          typeof body === 'object' && body !== null && 'error' in body
            ? String(body.error?.message ?? 'Failed to load writing sessions.')
            : `Failed to load writing sessions (${response.status})`;
        setError(message);
        track('writing_session_history.load_failure', {
          status: response.status,
        });
        return;
      }

      const data = (await response.json()) as WritingSessionsListResponse;
      setSessions(data.sessions);
      setTotal(data.total);
      track('writing_session_history.load_success', {
        count: data.sessions.length,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load writing sessions.';
      setError(message);
      captureException(err, { source: 'writing_session_history.load' });
    } finally {
      setIsLoading(false);
    }
  }, [track, captureException]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  const handleOpenSession = useCallback(
    (session: WritingSession) => {
      let targetUrl: Route;
      if (session.storySparkHistoryId) {
        targetUrl = `/story-forge/spark/${encodeURIComponent(session.storySparkHistoryId)}/${encodeURIComponent(session.id)}` as Route;
      } else {
        targetUrl = `/story-forge/session/${encodeURIComponent(session.id)}` as Route;
      }
      router.push(targetUrl);
      track('writing_session_history.opened_session', {
        session_id: session.id,
        has_spark: Boolean(session.storySparkHistoryId),
      });
    },
    [router, track],
  );

  const getDisplayTitle = useCallback((session: WritingSession): string => {
    if (session.title) {
      return session.title;
    }
    if (session.storySparkHistoryId) {
      return 'Untitled Session';
    }
    return 'Free Writing';
  }, []);

  const getCharacterCount = useCallback((session: WritingSession): number => {
    return session.plainText?.length ?? 0;
  }, []);

  if (isLoading && sessions.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <Skeleton className="h-9 w-48 mb-2" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-9 w-24" />
        </div>
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <CardTitle>
                  <Skeleton className="h-6 w-48" />
                </CardTitle>
                <CardDescription>
                  <Skeleton className="h-4 w-32 mt-2" />
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-4 w-4/6" />
                </div>
                <div className="mt-4 flex gap-2">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 w-20" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (error && sessions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Something went wrong</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => void loadSessions()}>
            <RefreshCcw className="mr-2 h-4 w-4" />
            Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold">Writing Sessions</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {total === 0
              ? 'No writing sessions yet.'
              : `${total} writing session${total === 1 ? '' : 's'}`}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void loadSessions()}
          disabled={isLoading}
        >
          {isLoading ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCcw className="mr-2 h-4 w-4" />
          )}
          Refresh
        </Button>
      </div>

      {error && sessions.length > 0 ? (
        <Card className="border-destructive/30 bg-destructive/10">
          <CardContent className="pt-6">
            <p className="text-sm text-destructive">{error}</p>
          </CardContent>
        </Card>
      ) : null}

      {sessions.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12 text-center">
            <FileText className="mb-4 h-12 w-12 text-muted-foreground" />
            <CardTitle className="mb-2">No writing sessions</CardTitle>
            <CardDescription className="max-w-sm">
              Start a new writing session from the Story Forge to see it here.
            </CardDescription>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {isLoading && sessions.length > 0 ? (
            <>
              {sessions.map((session) => (
                <Card key={session.id} className="opacity-60">
                  <CardHeader>
                    <Skeleton className="h-6 w-3/4 mb-2" />
                    <Skeleton className="h-4 w-1/2" />
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-5/6" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </>
          ) : (
            <>
              {sessions.map((session) => (
            <Card
              key={session.id}
              className="cursor-pointer transition-colors hover:bg-accent/50"
              onClick={() => handleOpenSession(session)}
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="line-clamp-2 text-lg">
                    {getDisplayTitle(session)}
                  </CardTitle>
                  <Badge
                    variant={STATUS_BADGE_VARIANTS[session.status] ?? 'outline'}
                    className="shrink-0"
                  >
                    {session.status.replace('_', ' ')}
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Updated {new Date(session.updatedAt).toLocaleString()}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  {getCharacterCount(session) > 0 ? (
                    <p className="text-muted-foreground">
                      {getCharacterCount(session).toLocaleString()} characters
                    </p>
                  ) : (
                    <p className="text-muted-foreground italic">Empty session</p>
                  )}
                  {session.storySparkHistoryId ? (
                    <Badge variant="outline" className="text-xs">
                      With Spark
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs">
                      Standalone
                    </Badge>
                  )}
                </div>
              </CardContent>
              </Card>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
};

