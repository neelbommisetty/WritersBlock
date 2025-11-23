'use client';

import { useState, useCallback } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Star, StarOff, ExternalLink, Loader2 } from 'lucide-react';
import type { StorySparkHistoryEntry } from '@/lib/api/client';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader } from './ui/card';
import { cn } from '@/lib/utils';

interface SparkHistoryCardProps {
  entry: StorySparkHistoryEntry;
  isUpdatePending: boolean;
  onFavoriteToggle: (entry: StorySparkHistoryEntry) => void | Promise<void>;
}

const MAX_PREVIEW_LENGTH = 200;

export const SparkHistoryCard = ({
  entry,
  isUpdatePending,
  onFavoriteToggle,
}: SparkHistoryCardProps) => {
  const router = useRouter();
  const [isExpanded, setIsExpanded] = useState(false);
  const bodyText = entry.storySpark.body ?? 'No spark body stored for this entry.';
  const shouldTruncate = bodyText.length > MAX_PREVIEW_LENGTH;
  const displayText = isExpanded || !shouldTruncate ? bodyText : `${bodyText.slice(0, MAX_PREVIEW_LENGTH)}...`;

  const handleOpenInStoryForge = useCallback(() => {
    if (typeof window === 'undefined') {
      return;
    }

    try {
      sessionStorage.setItem(`writersblock:story-forge:spark:${entry.id}`, JSON.stringify(entry));
    } catch (error) {
      console.warn('Failed to persist Story Forge seed from history', error);
    }

    const targetUrl = `/story-forge/spark/${encodeURIComponent(entry.id)}` as Route;
    router.push(targetUrl);
  }, [entry, router]);

  const handleFavoriteToggle = useCallback(() => {
    void onFavoriteToggle(entry);
  }, [entry, onFavoriteToggle]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <Badge>{entry.genre.name}</Badge>
          <Badge variant="outline">{entry.plotPoint.name}</Badge>
          <Badge variant="outline">{entry.worldSetting.name}</Badge>
          {entry.hasActiveSession ? (
            <Badge variant="default" className="bg-green-600 hover:bg-green-700 border border-green-600">
              In Progress
            </Badge>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="icon"
            disabled={isUpdatePending}
            onClick={handleFavoriteToggle}
            aria-label={entry.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
            className="h-9 w-9"
          >
            {isUpdatePending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : entry.isFavorite ? (
              <Star className="h-4 w-4 fill-current" aria-hidden />
            ) : (
              <StarOff className="h-4 w-4" aria-hidden />
            )}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleOpenInStoryForge}
            className="gap-2"
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
            Open
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <h3 className="font-display text-lg text-foreground mb-2">
            {entry.storySpark.title ?? 'Untitled spark'}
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
          {entry.storySpark.hint ? (
            <p className="mt-2 rounded-lg border border-border/40 bg-muted/20 p-4 text-sm italic text-foreground/75">
              {entry.storySpark.hint}
            </p>
          ) : null}
        </div>
        <p className="text-xs text-foreground/60">
          Saved {new Date(entry.createdAt).toLocaleString()}
        </p>
      </CardContent>
    </Card>
  );
};

