'use client';

import { useState, useCallback } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { FileText, ExternalLink } from 'lucide-react';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader } from './ui/card';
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

interface WritingSessionHistoryCardProps {
  session: WritingSession;
  onOpenSession: (session: WritingSession) => void;
}

const STATUS_BADGE_VARIANTS: Record<string, 'default' | 'secondary' | 'outline'> = {
  IN_PROGRESS: 'default',
  COMPLETED: 'secondary',
  ARCHIVED: 'outline',
} as const;

const MAX_PREVIEW_LENGTH = 300;

export const WritingSessionHistoryCard = ({
  session,
  onOpenSession,
}: WritingSessionHistoryCardProps) => {
  const router = useRouter();
  const [isExpanded, setIsExpanded] = useState(false);

  const getDisplayTitle = useCallback((): string => {
    if (session.title) {
      return session.title;
    }
    if (session.storySparkHistoryId) {
      return 'Untitled Session';
    }
    return 'Free Writing';
  }, [session]);

  const getCharacterCount = useCallback((): number => {
    return session.plainText?.length ?? 0;
  }, [session]);

  const handleOpenSession = useCallback(() => {
    onOpenSession(session);
  }, [session, onOpenSession]);

  const bodyText = session.plainText ?? 'Empty session';
  const shouldTruncate = bodyText.length > MAX_PREVIEW_LENGTH;
  const displayText =
    isExpanded || !shouldTruncate ? bodyText : `${bodyText.slice(0, MAX_PREVIEW_LENGTH)}...`;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Badge
            variant={STATUS_BADGE_VARIANTS[session.status] ?? 'outline'}
            className={cn(
              session.status === 'IN_PROGRESS' && "bg-green-600 hover:bg-green-700 border border-green-600"
            )}
          >
            {session.status.replace('_', ' ')}
          </Badge>
          {session.storySparkHistoryId ? (
            <Badge variant="outline">With Spark</Badge>
          ) : (
            <Badge variant="outline">Standalone</Badge>
          )}
          {getCharacterCount() > 0 && (
            <Badge variant="outline" className="flex items-center gap-1">
              <FileText className="h-3 w-3" aria-hidden />
              {getCharacterCount().toLocaleString()} chars
            </Badge>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handleOpenSession} className="gap-2">
            <ExternalLink className="h-4 w-4" aria-hidden />
            Open
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <h3 className="font-display text-lg text-foreground mb-2">
            {getDisplayTitle()}
          </h3>
          <p
            className={cn(
              'rounded-lg border border-border/60 bg-muted/40 p-4 text-sm leading-relaxed text-foreground/90',
              !isExpanded && shouldTruncate && 'line-clamp-4',
            )}
          >
            {displayText}
          </p>
          {shouldTruncate && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsExpanded(!isExpanded)}
              className="mt-2"
            >
              {isExpanded ? 'Show Less' : 'Show More'}
            </Button>
          )}
        </div>
        <p className="text-xs text-foreground/60">
          Updated {new Date(session.updatedAt).toLocaleString()}
        </p>
      </CardContent>
    </Card>
  );
};

