'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { Loader2, RefreshCcw, Star, StarOff, Sparkles } from 'lucide-react';
import Link from 'next/link';

import {
  ApiError,
  getGenres,
  getPlotPoints,
  getStorySparkHistory,
  getWorldSettings,
  type StorySparkHistoryEntry,
  updateStorySparkHistory,
} from '@/lib/api/client';
import type { Genre, PlotPoint, WorldSetting } from '@writers-block/story-spark-generator';

import {
  buildGenreOptions,
  buildPlotPointOptions,
  buildWorldSettingOptions,
} from './catalog/catalog-utils';
import { PromptCatalogSelect } from './catalog/prompt-catalog-select';
import { CollapsibleFilters } from './catalog/collapsible-filters';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Skeleton } from './ui/skeleton';
import { SparkHistoryCard } from './story-spark-history-card';
import { useInfiniteScroll } from '@/lib/hooks/use-infinite-scroll';

import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

interface CatalogState {
  readonly genres: readonly Genre[];
  readonly plotPoints: readonly PlotPoint[];
  readonly worldSettings: readonly WorldSetting[];
}

const ALL_GENRES_VALUE = 'ALL_GENRES';
const ALL_PLOT_POINTS_VALUE = 'ALL_PLOT_POINTS';
const ALL_WORLD_SETTINGS_VALUE = 'ALL_WORLD_SETTINGS';

export const StorySparkHistory = () => {
  const [catalogs, setCatalogs] = useState<CatalogState | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);

  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [genreFilter, setGenreFilter] = useState<string>(ALL_GENRES_VALUE);
  const [plotFilter, setPlotFilter] = useState<string>(ALL_PLOT_POINTS_VALUE);
  const [worldFilter, setWorldFilter] = useState<string>(ALL_WORLD_SETTINGS_VALUE);

  const [entries, setEntries] = useState<StorySparkHistoryEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [pendingUpdates, setPendingUpdates] = useState<Set<string>>(new Set());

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


  const genreOptions = useMemo(() => {
    if (!catalogs) {
      return [];
    }

    return buildGenreOptions(catalogs.genres);
  }, [catalogs]);

  const plotPointOptions = useMemo(() => {
    if (!catalogs) {
      return [];
    }

    return buildPlotPointOptions(catalogs.plotPoints);
  }, [catalogs]);

  const worldSettingOptions = useMemo(() => {
    if (!catalogs) {
      return [];
    }

    return buildWorldSettingOptions(catalogs.worldSettings);
  }, [catalogs]);

  const setPendingUpdate = useCallback((id: string, pending: boolean) => {
    setPendingUpdates((previous) => {
      const next = new Set(previous);
      if (pending) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const isUpdatePending = useCallback((id: string) => pendingUpdates.has(id), [pendingUpdates]);

  const loadHistory = useCallback(
    async (offset: number = 0, append: boolean = false) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingHistory(true);
      }
      setHistoryError(null);

      try {
        const response = await getStorySparkHistory({
          favorite: favoritesOnly ? true : undefined,
          genreId: genreFilter === ALL_GENRES_VALUE ? undefined : genreFilter,
          plotPointId: plotFilter === ALL_PLOT_POINTS_VALUE ? undefined : plotFilter,
          worldSettingId: worldFilter === ALL_WORLD_SETTINGS_VALUE ? undefined : worldFilter,
          limit: 20,
          offset,
        });

        if (append) {
          setEntries((prev) => [...prev, ...response.storySparks]);
        } else {
          setEntries(response.storySparks);
        }
        setTotal(response.total);
        track('story_spark_history.load.succeeded', {
          total: response.total,
          count: response.storySparks.length,
          offset,
          favorite_only: favoritesOnly,
          genre_id: genreFilter === ALL_GENRES_VALUE ? null : genreFilter,
          plot_point_id: plotFilter === ALL_PLOT_POINTS_VALUE ? null : plotFilter,
          world_setting_id: worldFilter === ALL_WORLD_SETTINGS_VALUE ? null : worldFilter,
        });
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : 'We could not load your story spark history. Please try again soon.';
        setHistoryError(message);
        track('story_spark_history.load.failed', {
          is_api_error: error instanceof ApiError,
          offset,
        });
        captureException(error, {
          source: 'story_spark_history.load',
          message,
          offset,
        });
      } finally {
        if (append) {
          setIsLoadingMore(false);
        } else {
          setIsLoadingHistory(false);
        }
      }
    },
    [captureException, favoritesOnly, genreFilter, plotFilter, track, worldFilter],
  );

  const refreshHistory = useCallback(() => {
    void loadHistory(0, false);
  }, [loadHistory]);

  const loadMore = useCallback(() => {
    return loadHistory(entries.length, true);
  }, [loadHistory, entries.length]);

  useEffect(() => {
    let cancelled = false;

    const loadCatalogs = async () => {
      setIsCatalogLoading(true);
      setCatalogError(null);

      try {
        const [genres, plotPoints, worldSettings] = await Promise.all([
          getGenres(),
          getPlotPoints(),
          getWorldSettings(),
        ]);

        if (!cancelled) {
          setCatalogs({ genres, plotPoints, worldSettings });
          track('story_spark_history.catalogs.loaded', {
            genres_count: genres.length,
            plot_points_count: plotPoints.length,
            world_settings_count: worldSettings.length,
          });
        }
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof ApiError
              ? error.message
              : 'We could not load the spark catalogs. Filters will appear once they load.';
          setCatalogError(message);
          track('story_spark_history.catalogs.failed', {
            is_api_error: error instanceof ApiError,
          });
          captureException(error, {
            source: 'story_spark_history.catalogs',
          });
        }
      } finally {
        if (!cancelled) {
          setIsCatalogLoading(false);
        }
      }
    };

    void loadCatalogs();

    return () => {
      cancelled = true;
    };
  }, [captureException, track]);

  // Reset and reload when filters change
  useEffect(() => {
    setEntries([]);
    void loadHistory(0, false);
  }, [favoritesOnly, genreFilter, plotFilter, worldFilter, loadHistory]);

  // Infinite scroll hook
  const { sentinelRef } = useInfiniteScroll({
    hasMore: entries.length < total,
    isLoading: isLoadingMore || isLoadingHistory,
    onLoadMore: loadMore,
  });

  const toggleFavorites = useCallback(() => {
    setFavoritesOnly((previous) => {
      const next = !previous;
      track('story_spark_history.favorites_toggled', {
        next_enabled: next,
      });
      return next;
    });
  }, [track]);

  const updateGenreFilter = useCallback(
    (value: string) => {
      const nextValue = value === ALL_GENRES_VALUE ? ALL_GENRES_VALUE : value;
      setGenreFilter(nextValue);
      track('story_spark_history.genre_filter_changed', {
        genre_id: nextValue === ALL_GENRES_VALUE ? null : nextValue,
      });
    },
    [track],
  );

  const updatePlotFilter = useCallback(
    (value: string) => {
      const nextValue = value === ALL_PLOT_POINTS_VALUE ? ALL_PLOT_POINTS_VALUE : value;
      setPlotFilter(nextValue);
      track('story_spark_history.plot_filter_changed', {
        plot_point_id: nextValue === ALL_PLOT_POINTS_VALUE ? null : nextValue,
      });
    },
    [track],
  );

  const updateWorldFilter = useCallback(
    (value: string) => {
      const nextValue = value === ALL_WORLD_SETTINGS_VALUE ? ALL_WORLD_SETTINGS_VALUE : value;
      setWorldFilter(nextValue);
      track('story_spark_history.world_filter_changed', {
        world_setting_id: nextValue === ALL_WORLD_SETTINGS_VALUE ? null : nextValue,
      });
    },
    [track],
  );

  const handleFavoriteToggle = useCallback(
    async (entry: StorySparkHistoryEntry) => {
      const nextFavorite = !entry.isFavorite;
      setPendingUpdate(entry.id, true);
      setHistoryError(null);

      // Optimistically update local state
      setEntries((prev) =>
        prev.map((e) => (e.id === entry.id ? { ...e, isFavorite: nextFavorite } : e)),
      );

      try {
        await updateStorySparkHistory(entry.id, { isFavorite: nextFavorite });
        track('story_spark_history.favorite_updated', {
          history_id: entry.id,
          next_favorite: nextFavorite,
        });
      } catch (error) {
        // Revert optimistic update on error
        setEntries((prev) =>
          prev.map((e) => (e.id === entry.id ? { ...e, isFavorite: entry.isFavorite } : e)),
        );
        const message =
          error instanceof ApiError
            ? error.message
            : 'We could not update that spark. Please try again soon.';
        setHistoryError(message);
        track('story_spark_history.favorite_update_failed', {
          history_id: entry.id,
          next_favorite: nextFavorite,
          is_api_error: error instanceof ApiError,
        });
        captureException(error, {
          source: 'story_spark_history.favorite_update',
          history_id: entry.id,
          message,
        });
      } finally {
        setPendingUpdate(entry.id, false);
      }
    },
    [captureException, setPendingUpdate, track],
  );

  if (isCatalogLoading) {
    return (
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <Skeleton className="h-6 w-40 mb-2" />
              <Skeleton className="h-4 w-96 max-w-full" />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Skeleton className="h-9 w-32" />
              <Skeleton className="h-9 w-24" />
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>
            <Skeleton className="h-4 w-32" />
          </CardContent>
        </Card>
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Card key={i}>
              <CardHeader>
                <div className="flex gap-2">
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 w-20" />
                </div>
              </CardHeader>
              <CardContent>
                <Skeleton className="h-6 w-3/4 mb-2" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (catalogError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Something went wrong</CardTitle>
          <CardDescription>{catalogError}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Story spark history</CardTitle>
            <CardDescription>
              Browse the sparks you’ve forged so far. Filter by favourites or catalog to find the
              next idea worth revisiting.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <Button variant="outline" size="sm" onClick={toggleFavorites}>
              {favoritesOnly ? (
                <>
                  <Star className="mr-2 h-4 w-4" aria-hidden /> Showing favourites
                </>
              ) : (
                <>
                  <StarOff className="mr-2 h-4 w-4" aria-hidden /> All sparks
                </>
              )}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={isLoadingHistory}
              onClick={() => {
                void refreshHistory();
              }}
            >
              {isLoadingHistory ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <RefreshCcw className="mr-2 h-4 w-4" aria-hidden />
              )}
              Refresh
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <CollapsibleFilters>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <PromptCatalogSelect
                id="genre-filter"
                label="Genre"
                placeholder="All genres"
                value={genreFilter === ALL_GENRES_VALUE ? undefined : genreFilter}
                onValueChange={updateGenreFilter}
                options={genreOptions}
                includeAllOption={{ id: ALL_GENRES_VALUE, label: 'All genres' }}
              />
              <PromptCatalogSelect
                id="plot-filter"
                label="Plot point"
                placeholder="All plot points"
                value={plotFilter === ALL_PLOT_POINTS_VALUE ? undefined : plotFilter}
                onValueChange={updatePlotFilter}
                options={plotPointOptions}
                includeAllOption={{ id: ALL_PLOT_POINTS_VALUE, label: 'All plot points' }}
              />
              <PromptCatalogSelect
                id="world-filter"
                label="World setting"
                placeholder="All settings"
                value={worldFilter === ALL_WORLD_SETTINGS_VALUE ? undefined : worldFilter}
                onValueChange={updateWorldFilter}
                options={worldSettingOptions}
                includeAllOption={{ id: ALL_WORLD_SETTINGS_VALUE, label: 'All settings' }}
              />
            </div>
          </CollapsibleFilters>
          {historyError ? <p className="text-sm text-red-600">{historyError}</p> : null}
          <p className="text-sm text-foreground/70">Total sparks: {total}</p>
        </CardContent>
      </Card>

      <div className="space-y-4">
        {isLoadingHistory ? (
          <div className="space-y-4">
            {Array.from({ length: 3 }).map((_, i) => (
              <Card key={i}>
                <CardHeader>
                  <div className="flex gap-2">
                    <Skeleton className="h-5 w-16" />
                    <Skeleton className="h-5 w-24" />
                    <Skeleton className="h-5 w-20" />
                  </div>
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-6 w-3/4 mb-2" />
                  <Skeleton className="h-20 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : entries.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <Sparkles className="mb-4 h-12 w-12 text-muted-foreground" />
              <CardTitle className="mb-2">No story sparks yet</CardTitle>
              <CardDescription className="max-w-sm mb-4">
                Generate your first story spark to see it appear here.
              </CardDescription>
              <Button asChild>
                <Link href={'/story-spark' as Route}>
                  <Sparkles className="mr-2 h-4 w-4" />
                  Generate New Spark
                </Link>
              </Button>
            </CardContent>
          </Card>
        ) : (
          <>
            {entries.map((entry) => (
              <SparkHistoryCard
                key={entry.id}
                entry={entry}
                isUpdatePending={isUpdatePending(entry.id)}
                onFavoriteToggle={handleFavoriteToggle}
              />
            ))}
            {entries.length < total && (
              <div ref={sentinelRef} className="flex justify-center py-4">
                {isLoadingMore && (
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
