'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCcw, FileText, PenTool } from 'lucide-react';
import Link from 'next/link';

import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Skeleton } from './ui/skeleton';
import { WritingSessionHistoryCard } from './writing-session-history-card';
import { useInfiniteScroll } from '@/lib/hooks/use-infinite-scroll';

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

export const WritingSessionHistory = () => {
  const [sessions, setSessions] = useState<WritingSession[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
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

  const loadSessions = useCallback(
    async (offset: number = 0, append: boolean = false) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const url = new URL('/api/sessions', window.location.origin);
        url.searchParams.set('limit', '20');
        url.searchParams.set('offset', String(offset));

        const response = await fetch(url.toString(), {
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
            offset,
          });
          return;
        }

        const data = (await response.json()) as WritingSessionsListResponse;
        if (append) {
          setSessions((prev) => [...prev, ...data.sessions]);
        } else {
          setSessions(data.sessions);
        }
        setTotal(data.total);
        track('writing_session_history.load_success', {
          count: data.sessions.length,
          total: data.total,
          offset,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load writing sessions.';
        setError(message);
        captureException(err, { source: 'writing_session_history.load', offset });
      } finally {
        if (append) {
          setIsLoadingMore(false);
        } else {
          setIsLoading(false);
        }
      }
    },
    [track, captureException],
  );

  const refreshSessions = useCallback(() => {
    void loadSessions(0, false);
  }, [loadSessions]);

  const loadMore = useCallback(() => {
    void loadSessions(sessions.length, true);
  }, [loadSessions, sessions.length]);

  useEffect(() => {
    void loadSessions(0, false);
  }, [loadSessions]);

  // Infinite scroll hook
  const { sentinelRef } = useInfiniteScroll({
    hasMore: sessions.length < total,
    isLoading: isLoadingMore || isLoading,
    onLoadMore: loadMore,
  });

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
          onClick={refreshSessions}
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
            <CardDescription className="max-w-sm mb-4">
              Start a new writing session from the Story Forge to see it here.
            </CardDescription>
            <Button asChild>
              <Link href={'/story-forge' as Route}>
                <PenTool className="mr-2 h-4 w-4" />
                Start New Session
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sessions.map((session) => (
              <WritingSessionHistoryCard
                key={session.id}
                session={session}
                onOpenSession={handleOpenSession}
              />
            ))}
          </div>
          {sessions.length < total && (
            <div ref={sentinelRef} className="flex justify-center py-4">
              {isLoadingMore && (
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

