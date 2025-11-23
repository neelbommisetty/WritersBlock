'use client';

import { useCallback } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
import { Badge } from './ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from './ui/card';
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

export const WritingSessionHistoryCard = ({
  session,
  onOpenSession,
}: WritingSessionHistoryCardProps) => {
  const router = useRouter();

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

  const handleClick = useCallback(() => {
    onOpenSession(session);
  }, [session, onOpenSession]);

  return (
    <Card
      className={cn(
        'cursor-pointer transition-colors hover:bg-accent/50',
        'h-full flex flex-col',
      )}
      onClick={handleClick}
    >
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="line-clamp-2 text-lg flex-1">
            {getDisplayTitle()}
          </CardTitle>
          <Badge
            variant={STATUS_BADGE_VARIANTS[session.status] ?? 'outline'}
            className={cn(
              "shrink-0",
              session.status === 'IN_PROGRESS' && "bg-green-600 hover:bg-green-700 border border-green-600"
            )}
          >
            {session.status.replace('_', ' ')}
          </Badge>
        </div>
        <CardDescription className="text-xs">
          Updated {new Date(session.updatedAt).toLocaleString()}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col justify-between space-y-4">
        {session.plainText && session.plainText.length > 0 ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground line-clamp-3 md:line-clamp-4 leading-relaxed">
              {session.plainText}
            </p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground italic">Empty session</p>
        )}
        <div className="space-y-2 text-sm">
          {getCharacterCount() > 0 ? (
            <p className="text-muted-foreground flex items-center gap-2">
              <FileText className="h-4 w-4" aria-hidden />
              {getCharacterCount().toLocaleString()} characters
            </p>
          ) : null}
          {session.storySparkHistoryId ? (
            <Badge variant="outline" className="text-xs w-fit">
              With Spark
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs w-fit">
              Standalone
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

