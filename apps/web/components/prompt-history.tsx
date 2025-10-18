'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Columns,
  Loader2,
  RefreshCcw,
  Star,
  StarOff,
  List,
  Sparkles,
} from 'lucide-react';

import {
  ApiError,
  PROMPT_STATUS_VALUES,
  getGenres,
  getPlotPoints,
  getPromptHistory,
  getWorldSettings,
  type PromptHistoryEntry,
  type PromptHistoryGroupKey,
  type PromptHistoryGroups,
  type PromptHistoryViewMode,
  type PromptStatusValue,
  updatePromptHistory,
} from '@/lib/api/client';
import type { Genre, PlotPoint, WorldSetting } from '@writers-block/story-prompt-generator';

import {
  buildGenreOptions,
  buildPlotPointOptions,
  buildWorldSettingOptions,
} from './catalog/catalog-utils';
import { PromptCatalogSelect } from './catalog/prompt-catalog-select';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { LoadingScene } from './loading-scene';

import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

interface CatalogState {
  readonly genres: readonly Genre[];
  readonly plotPoints: readonly PlotPoint[];
  readonly worldSettings: readonly WorldSetting[];
}

type HistoryStatusFilter = PromptStatusValue | 'ALL';

const PROMPT_STATUS_LABELS: Record<PromptStatusValue, string> = {
  BACKLOG: 'Backlog',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived',
};

const HISTORY_GROUP_ORDER: PromptHistoryGroupKey[] = [
  'favorites',
  'inProgress',
  'completed',
  'backlog',
  'archived',
];

const HISTORY_GROUP_LABELS: Record<PromptHistoryGroupKey, string> = {
  favorites: 'Favorites',
  inProgress: 'In progress',
  completed: 'Completed',
  backlog: 'Backlog',
  archived: 'Archived',
};

const HISTORY_VIEW_OPTIONS: readonly { value: PromptHistoryViewMode; label: string; icon: typeof List }[] =
  [
    { value: 'list', label: 'List view', icon: List },
    { value: 'grouped', label: 'Grouped view', icon: Columns },
  ];

const ALL_STATUSES_VALUE = 'ALL' as const;
const ALL_GENRES_VALUE = 'ALL_GENRES';
const ALL_PLOT_POINTS_VALUE = 'ALL_PLOT_POINTS';
const ALL_WORLD_SETTINGS_VALUE = 'ALL_WORLD_SETTINGS';

export const PromptHistory = () => {
  const [catalogs, setCatalogs] = useState<CatalogState | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);

  const [historyViewMode, setHistoryViewMode] = useState<PromptHistoryViewMode>('list');
  const [historyStatusFilter, setHistoryStatusFilter] =
    useState<HistoryStatusFilter>(ALL_STATUSES_VALUE);
  const [historyFavoritesOnly, setHistoryFavoritesOnly] = useState(false);
  const [historyGenreFilter, setHistoryGenreFilter] = useState<string>(ALL_GENRES_VALUE);
  const [historyPlotFilter, setHistoryPlotFilter] = useState<string>(ALL_PLOT_POINTS_VALUE);
  const [historyWorldFilter, setHistoryWorldFilter] =
    useState<string>(ALL_WORLD_SETTINGS_VALUE);

  const [historyEntries, setHistoryEntries] = useState<PromptHistoryEntry[]>([]);
  const [historyGroups, setHistoryGroups] = useState<PromptHistoryGroups | null>(null);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [pendingHistoryUpdates, setPendingHistoryUpdates] = useState<Set<string>>(new Set());

  const posthog = usePostHog();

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

  const setHistoryUpdatePending = useCallback((id: string, pending: boolean) => {
    setPendingHistoryUpdates((previous) => {
      const next = new Set(previous);
      if (pending) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }, []);

  const isHistoryUpdatePending = useCallback(
    (id: string) => pendingHistoryUpdates.has(id),
    [pendingHistoryUpdates],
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

  const historyQueryOptions = useMemo(
    () => ({
      statuses: historyStatusFilter === ALL_STATUSES_VALUE ? undefined : [historyStatusFilter],
      favorite: historyFavoritesOnly ? true : undefined,
      genreId: historyGenreFilter === ALL_GENRES_VALUE ? undefined : historyGenreFilter,
      plotPointId: historyPlotFilter === ALL_PLOT_POINTS_VALUE ? undefined : historyPlotFilter,
      worldSettingId:
        historyWorldFilter === ALL_WORLD_SETTINGS_VALUE ? undefined : historyWorldFilter,
      view: historyViewMode,
    }),
    [
      historyStatusFilter,
      historyFavoritesOnly,
      historyGenreFilter,
      historyPlotFilter,
      historyWorldFilter,
      historyViewMode,
    ],
  );

  const refreshHistory = useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);

    try {
      const response = await getPromptHistory(historyQueryOptions);

      if (response.kind === 'grouped') {
        setHistoryGroups(response.groups);
        setHistoryEntries([]);
      } else {
        setHistoryGroups(null);
        setHistoryEntries(response.prompts);
      }

      setHistoryTotal(response.total);

      track('prompt_history.loaded', {
        view_mode: historyQueryOptions.view ?? 'list',
        total: response.total,
        has_filters:
          Boolean(historyQueryOptions.statuses?.length) ||
          historyQueryOptions.favorite !== undefined ||
          Boolean(historyQueryOptions.genreId) ||
          Boolean(historyQueryOptions.plotPointId) ||
          Boolean(historyQueryOptions.worldSettingId),
      });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not load your saved prompts. Please try again soon.';
      setHistoryError(message);
      track('prompt_history.load_failed', {
        view_mode: historyQueryOptions.view ?? 'list',
        is_api_error: error instanceof ApiError,
      });
      captureException(error, {
        source: 'prompt_history.load',
      });
    } finally {
      setHistoryLoading(false);
    }
  }, [captureException, historyQueryOptions, track]);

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
          track('prompt_history.catalogs.loaded', {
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
              : 'We could not load the prompt catalogs. Filters will appear once they load.';
          setCatalogError(message);
          track('prompt_history.catalogs.failed', {
            is_api_error: error instanceof ApiError,
          });
          captureException(error, {
            source: 'prompt_history.catalogs',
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

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  const handleHistoryStatusFilterChange = useCallback(
    (value: string) => {
      const nextValue =
        value === ALL_STATUSES_VALUE ? ALL_STATUSES_VALUE : (value as PromptStatusValue);
      setHistoryStatusFilter(nextValue);
      track('prompt_history.status_filter_changed', {
        next_status: nextValue === ALL_STATUSES_VALUE ? ALL_STATUSES_VALUE : nextValue,
      });
    },
    [track],
  );

  const handleHistoryGenreFilterChange = useCallback(
    (value: string) => {
      const nextValue = value === ALL_GENRES_VALUE ? ALL_GENRES_VALUE : value;
      setHistoryGenreFilter(nextValue);
      track('prompt_history.genre_filter_changed', {
        genre_id: nextValue === ALL_GENRES_VALUE ? null : nextValue,
      });
    },
    [track],
  );

  const handleHistoryPlotFilterChange = useCallback(
    (value: string) => {
      const nextValue = value === ALL_PLOT_POINTS_VALUE ? ALL_PLOT_POINTS_VALUE : value;
      setHistoryPlotFilter(nextValue);
      track('prompt_history.plot_filter_changed', {
        plot_point_id: nextValue === ALL_PLOT_POINTS_VALUE ? null : nextValue,
      });
    },
    [track],
  );

  const handleHistoryWorldFilterChange = useCallback(
    (value: string) => {
      const nextValue =
        value === ALL_WORLD_SETTINGS_VALUE ? ALL_WORLD_SETTINGS_VALUE : value;
      setHistoryWorldFilter(nextValue);
      track('prompt_history.world_filter_changed', {
        world_setting_id: nextValue === ALL_WORLD_SETTINGS_VALUE ? null : nextValue,
      });
    },
    [track],
  );

  const toggleHistoryFavorites = useCallback(() => {
    setHistoryFavoritesOnly((previous) => {
      const next = !previous;
      track('prompt_history.favorites_toggled', {
        next_enabled: next,
      });
      return next;
    });
  }, [track]);

  const handleHistoryViewChange = useCallback(
    (view: PromptHistoryViewMode) => {
      setHistoryViewMode(view);
      track('prompt_history.view_changed', {
        view_mode: view,
      });
    },
    [track],
  );

  const handleFavoriteToggle = useCallback(
    async (entry: PromptHistoryEntry) => {
      const nextFavorite = !entry.isFavorite;
      setHistoryUpdatePending(entry.id, true);
      setHistoryError(null);

      try {
        await updatePromptHistory(entry.id, { isFavorite: nextFavorite });
        track('prompt_history.favorite_updated', {
          history_id: entry.id,
          next_favorite: nextFavorite,
        });
        await refreshHistory();
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : 'We could not update the favorite state. Please try again soon.';
        setHistoryError(message);
        track('prompt_history.favorite_update_failed', {
          history_id: entry.id,
          is_api_error: error instanceof ApiError,
        });
        captureException(error, {
          source: 'prompt_history.favorite_update',
          history_id: entry.id,
        });
      } finally {
        setHistoryUpdatePending(entry.id, false);
      }
    },
    [captureException, refreshHistory, setHistoryUpdatePending, track],
  );

  const handleStatusChange = useCallback(
    async (entry: PromptHistoryEntry, status: PromptStatusValue) => {
      if (entry.status === status) {
        return;
      }

      setHistoryUpdatePending(entry.id, true);
      setHistoryError(null);

      try {
        await updatePromptHistory(entry.id, { status });
        track('prompt_history.status_updated', {
          history_id: entry.id,
          next_status: status,
        });
        await refreshHistory();
      } catch (error) {
        const message =
          error instanceof ApiError
            ? error.message
            : 'We could not update the prompt status. Please try again soon.';
        setHistoryError(message);
        track('prompt_history.status_update_failed', {
          history_id: entry.id,
          is_api_error: error instanceof ApiError,
        });
        captureException(error, {
          source: 'prompt_history.status_update',
          history_id: entry.id,
        });
      } finally {
        setHistoryUpdatePending(entry.id, false);
      }
    },
    [captureException, refreshHistory, setHistoryUpdatePending, track],
  );

  const renderStatusBadge = (status: PromptStatusValue) => (
    <Badge variant={status === 'COMPLETED' ? 'default' : status === 'IN_PROGRESS' ? 'secondary' : 'outline'}>
      {PROMPT_STATUS_LABELS[status]}
    </Badge>
  );

  const historyEmptyState = (
    <div className="rounded-lg border border-dashed border-border/70 bg-muted/30 p-10 text-center">
      <Sparkles className="mx-auto mb-3 h-6 w-6 text-muted-foreground" aria-hidden />
      <p className="font-medium text-foreground">No prompts match your filters yet.</p>
      <p className="mt-1 text-sm text-foreground/70">
        Generate or favorite prompts to see them appear here, or adjust your filters to widen the list.
      </p>
    </div>
  );

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-4">
          <CardTitle>Prompt history</CardTitle>
          <CardDescription>Review, favorite, and track progress on your generated prompts.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              {HISTORY_VIEW_OPTIONS.map(({ value, label, icon: Icon }) => (
                <Button
                  key={value}
                  type="button"
                  variant={historyViewMode === value ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => handleHistoryViewChange(value)}
                >
                  <Icon className="mr-2 h-4 w-4" aria-hidden />
                  {label}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant={historyFavoritesOnly ? 'default' : 'outline'}
                onClick={toggleHistoryFavorites}
              >
                {historyFavoritesOnly ? (
                  <Star className="mr-2 h-4 w-4" aria-hidden />
                ) : (
                  <StarOff className="mr-2 h-4 w-4" aria-hidden />
                )}
                Favorites only
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <p className="text-sm text-foreground/70">
                Showing {historyTotal} prompt{historyTotal === 1 ? '' : 's'}
              </p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => void refreshHistory()}
                disabled={historyLoading}
              >
                <RefreshCcw className="mr-2 h-4 w-4" aria-hidden />
                Refresh
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            <Select
              value={historyStatusFilter}
              onValueChange={handleHistoryStatusFilterChange}
            >
              <SelectTrigger>
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_STATUSES_VALUE}>All statuses</SelectItem>
                {PROMPT_STATUS_VALUES.map((status) => (
                  <SelectItem key={status} value={status}>
                    {PROMPT_STATUS_LABELS[status]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <PromptCatalogSelect
              id="history-genre-filter"
              ariaLabel="Filter by genre"
              placeholder="Filter by genre"
              value={historyGenreFilter}
              onValueChange={handleHistoryGenreFilterChange}
              disabled={isCatalogLoading || !!catalogError}
              options={genreOptions}
              includeAllOption={{ id: ALL_GENRES_VALUE, label: 'All genres' }}
            />
            <PromptCatalogSelect
              id="history-plot-filter"
              ariaLabel="Filter by plot point"
              placeholder="Filter by plot point"
              value={historyPlotFilter}
              onValueChange={handleHistoryPlotFilterChange}
              disabled={isCatalogLoading || !!catalogError}
              options={plotPointOptions}
              includeAllOption={{ id: ALL_PLOT_POINTS_VALUE, label: 'All plot points' }}
            />
            <PromptCatalogSelect
              id="history-world-filter"
              ariaLabel="Filter by world setting"
              placeholder="Filter by world setting"
              value={historyWorldFilter}
              onValueChange={handleHistoryWorldFilterChange}
              disabled={isCatalogLoading || !!catalogError}
              options={worldSettingOptions}
              includeAllOption={{ id: ALL_WORLD_SETTINGS_VALUE, label: 'All settings' }}
            />
          </div>
          {catalogError ? <p className="text-sm text-red-600">{catalogError}</p> : null}
        </CardContent>
      </Card>

      {historyError ? (
        <Card>
          <CardHeader>
            <CardTitle>We hit a snag</CardTitle>
            <CardDescription>{historyError}</CardDescription>
          </CardHeader>
          <CardContent>
            <Button onClick={() => void refreshHistory()} disabled={historyLoading}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {historyLoading ? (
        <LoadingScene label="Fetching your prompts…" />
      ) : historyViewMode === 'grouped' ? (
        <div className="space-y-6">
          {historyGroups &&
            HISTORY_GROUP_ORDER.map((group) => {
              const entries = historyGroups[group] ?? [];
              if (entries.length === 0) {
                return null;
              }

              return (
                <section key={group} className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-foreground">{HISTORY_GROUP_LABELS[group]}</h2>
                    <span className="text-sm text-foreground/70">{entries.length} prompt{entries.length === 1 ? '' : 's'}</span>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2">
                    {entries.map((entry) => (
                      <PromptHistoryCard
                        key={entry.id}
                        entry={entry}
                        onToggleFavorite={handleFavoriteToggle}
                        onStatusChange={handleStatusChange}
                        renderStatusBadge={renderStatusBadge}
                        isUpdating={isHistoryUpdatePending(entry.id)}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
          {historyGroups &&
          HISTORY_GROUP_ORDER.every((group) => (historyGroups[group] ?? []).length === 0)
            ? historyEmptyState
            : null}
        </div>
      ) : historyEntries.length === 0 ? (
        historyEmptyState
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {historyEntries.map((entry) => (
            <PromptHistoryCard
              key={entry.id}
              entry={entry}
              onToggleFavorite={handleFavoriteToggle}
              onStatusChange={handleStatusChange}
              renderStatusBadge={renderStatusBadge}
              isUpdating={isHistoryUpdatePending(entry.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface PromptHistoryCardProps {
  readonly entry: PromptHistoryEntry;
  readonly onToggleFavorite: (entry: PromptHistoryEntry) => Promise<void>;
  readonly onStatusChange: (entry: PromptHistoryEntry, status: PromptStatusValue) => Promise<void>;
  readonly renderStatusBadge: (status: PromptStatusValue) => JSX.Element;
  readonly isUpdating: boolean;
}

const PromptHistoryCard = ({
  entry,
  onToggleFavorite,
  onStatusChange,
  renderStatusBadge,
  isUpdating,
}: PromptHistoryCardProps) => {
  const statusChangeHandler = (value: string) => {
    if (!PROMPT_STATUS_VALUES.includes(value as PromptStatusValue)) {
      return;
    }
    void onStatusChange(entry, value as PromptStatusValue);
  };

  return (
    <Card className="h-full">
      <CardHeader className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {renderStatusBadge(entry.status)}
            <time className="text-xs text-foreground/60">
              {new Date(entry.updatedAt).toLocaleString()}
            </time>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void onToggleFavorite(entry)}
            disabled={isUpdating}
            aria-label={entry.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
          >
            {isUpdating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : entry.isFavorite ? (
              <Star className="h-4 w-4 fill-current text-yellow-500" aria-hidden />
            ) : (
              <StarOff className="h-4 w-4" aria-hidden />
            )}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge>{entry.genre.name}</Badge>
          <Badge variant="outline">{entry.plotPoint.name}</Badge>
          <Badge variant="outline">{entry.worldSetting.name}</Badge>
        </div>
        <div className="flex flex-col gap-2 text-sm">
          <p className="font-semibold text-foreground">{entry.prompt.title}</p>
          <p className="text-foreground/80">{entry.prompt.body}</p>
          {entry.prompt.hint ? (
            <p className="italic text-foreground/70">{entry.prompt.hint}</p>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-1 text-xs text-foreground/70">
          <p>
            <span className="font-medium">Plot premise:</span> {entry.plotPoint.premise ?? '—'}
          </p>
          <p>
            <span className="font-medium">Conflict:</span> {entry.plotPoint.conflict ?? '—'}
          </p>
          <p>
            <span className="font-medium">Hint included:</span> {entry.includeHint ? 'Yes' : 'No'}
          </p>
        </div>
        <Select value={entry.status} onValueChange={statusChangeHandler} disabled={isUpdating}>
          <SelectTrigger aria-label={`Update status for ${entry.prompt.title ?? 'prompt'}`}>
            <SelectValue placeholder="Update status" />
          </SelectTrigger>
          <SelectContent>
            {PROMPT_STATUS_VALUES.map((status) => (
              <SelectItem key={status} value={status}>
                {PROMPT_STATUS_LABELS[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-foreground/60">
          Last updated {new Date(entry.updatedAt).toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })}
        </p>
      </CardContent>
    </Card>
  );
};
