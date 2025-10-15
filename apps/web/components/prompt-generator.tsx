'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Shuffle, Sparkles } from 'lucide-react';

import {
  ApiError,
  createPrompt,
  getGenres,
  getPlotPoints,
  getRandomPrompt,
  getWorldSettings,
  type PromptGenreSummary,
} from '@/lib/api/client';
import {
  usePersistPromptSelection,
  usePromptState,
  useRecordPromptResult,
} from '@/lib/convex/prompt-state';
import type { PromptResultSource, PromptResultView, SelectionState } from '@/lib/convex/types';
import type {
  GeneratePromptResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-prompt-generator';
import type { PromptRequestBody } from '@writers-block/api/src/server';

import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

import { LoadingScene } from './loading-scene';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from './ui/select';

interface CatalogState {
  readonly genres: readonly Genre[];
  readonly plotPoints: readonly PlotPoint[];
  readonly worldSettings: readonly WorldSetting[];
}

interface PromptViewModel {
  readonly prompt: GeneratePromptResult;
  readonly genre: PromptGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
}

type GenreGroup = {
  readonly id: string;
  readonly label: string;
  readonly options: readonly GenreOption[];
};

type GenreOption = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
};

const formatLabel = (value: string | undefined) => {
  if (!value) {
    return 'General';
  }

  return value
    .split(/[._-]/)
    .filter(Boolean)
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(' ');
};

const resolveGenreGroupId = (genre: Genre) => {
  const [group] = genre.id.split('.');
  return group ?? genre.id;
};

const resolveGenreLabel = (genre: Genre) => genre.name;

const resolveGenreOptionId = (genre: Genre) => genre.id;

const buildGenreGroups = (genres: readonly Genre[]): GenreGroup[] => {
  const map = new Map<string, { id: string; label: string; options: GenreOption[] }>();

  genres.forEach((genre) => {
    const groupId = resolveGenreGroupId(genre);
    const option: GenreOption = {
      id: resolveGenreOptionId(genre),
      label: resolveGenreLabel(genre),
      description: genre.description,
    };

    const entry = map.get(groupId);
    if (entry) {
      entry.options.push(option);
    } else {
      map.set(groupId, {
        id: groupId,
        label: formatLabel(groupId),
        options: [option],
      });
    }
  });

  return Array.from(map.values()).map((group) => ({
    ...group,
    options: [...group.options].sort((a, b) => a.label.localeCompare(b.label)),
  }));
};

const sampleFrom = <T,>(items: readonly T[]) => {
  if (items.length === 0) {
    return undefined;
  }

  const index = Math.floor(Math.random() * items.length);
  return items[index];
};

const findGenreById = (genres: readonly Genre[], id: string | undefined) => {
  if (!id) {
    return undefined;
  }
  return (
    genres.find((genre) => resolveGenreOptionId(genre) === id) ??
    genres.find((genre) => resolveGenreLabel(genre) === id)
  );
};

const resolveWorldLabel = (world: WorldSetting) => world.name ?? world.id ?? 'Unknown setting';

const resolvePlotPointLabel = (plot: PlotPoint) => plot.plotPoint ?? plot.id;

const toPromptViewModelFromHistory = (entry: PromptResultView): PromptViewModel => ({
  prompt: entry.response.prompt,
  genre: entry.response.genre,
  plotPoint: entry.response.plotPoint,
  worldSetting: entry.response.worldSetting,
});

export const PromptGenerator = () => {
  const [catalogs, setCatalogs] = useState<CatalogState | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);
  const [hasRequestedCatalogs, setHasRequestedCatalogs] = useState(false);

  const [selectedGenreId, setSelectedGenreId] = useState('');
  const [selectedPlotPointId, setSelectedPlotPointId] = useState('');
  const [selectedWorldSettingId, setSelectedWorldSettingId] = useState('');

  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [result, setResult] = useState<PromptViewModel | null>(null);
  const [lastRequest, setLastRequest] = useState<PromptRequestBody | null>(null);
  const [areControlsOpen, setAreControlsOpen] = useState(false);
  const [hasHydratedState, setHasHydratedState] = useState(false);
  const [persistedHistoryId, setPersistedHistoryId] = useState<string | null>(null);

  const posthog = usePostHog();

  const { state: promptState, isLoading: isPromptStateLoading } = usePromptState();
  const persistSelection = usePersistPromptSelection();
  const recordPromptResult = useRecordPromptResult();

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

  const persistSelectionSafely = useCallback(
    (selection: SelectionState) => {
      void persistSelection(selection).catch((error: unknown) => {
        captureException(error, {
          source: 'prompt_generator.selection.persist',
          selection_genre_id: selection.genreId,
          selection_plot_point_id: selection.plotPointId,
          selection_world_setting_id: selection.worldSettingId,
        });
        track('prompt_generator.selection.persist_failed', {
          selection_genre_id: selection.genreId,
          selection_plot_point_id: selection.plotPointId,
          selection_world_setting_id: selection.worldSettingId,
        });
      });
    },
    [captureException, persistSelection, track],
  );

  const persistPromptRun = useCallback(
    async (source: PromptResultSource, payload: { request: PromptRequestBody; response: PromptViewModel }) => {
      try {
        await recordPromptResult({
          source,
          request: {
            genreId: payload.request.genreId,
            plotPointId: payload.request.plotPointId,
            worldSettingId: payload.request.worldSettingId,
          },
          response: {
            prompt: payload.response.prompt,
            genre: payload.response.genre,
            plotPoint: payload.response.plotPoint,
            worldSetting: payload.response.worldSetting,
          },
        });
      } catch (error) {
        captureException(error, {
          source: 'prompt_generator.convex.persist_prompt',
          event_source: source,
        });
        track('prompt_generator.convex.persist_failed', {
          event_source: source,
        });
      }
    },
    [captureException, recordPromptResult, track],
  );

  useEffect(() => {
    if (isPromptStateLoading || hasRequestedCatalogs) {
      return;
    }

    let cancelled = false;

    const fetchCatalogs = async () => {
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
          track('prompt_generator.catalogs.loaded', {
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
              : 'We could not load the catalogs. Please try again soon.';
          setCatalogError(message);
          track('prompt_generator.catalogs.failed', {
            is_api_error: error instanceof ApiError,
          });
          captureException(error, {
            source: 'prompt_generator.catalogs',
          });
        }
      } finally {
        if (!cancelled) {
          setIsCatalogLoading(false);
        }
      }
    };

    setHasRequestedCatalogs(true);
    void fetchCatalogs();

    return () => {
      cancelled = true;
    };
  }, [captureException, hasRequestedCatalogs, isPromptStateLoading, track]);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const syncControlsVisibility = () => {
      setAreControlsOpen(media.matches);
    };

    syncControlsVisibility();
    media.addEventListener('change', syncControlsVisibility);

    return () => {
      media.removeEventListener('change', syncControlsVisibility);
    };
  }, []);

  useEffect(() => {
    if (isPromptStateLoading) {
      return;
    }

    if (!promptState) {
      if (!hasHydratedState) {
        setHasHydratedState(true);
      }
      return;
    }

    if (!hasHydratedState) {
      setSelectedGenreId(promptState.selection.genreId ?? '');
      setSelectedPlotPointId(promptState.selection.plotPointId ?? '');
      setSelectedWorldSettingId(promptState.selection.worldSettingId ?? '');

      if (promptState.lastRequest) {
        setLastRequest({
          genreId: promptState.lastRequest.genreId,
          plotPointId: promptState.lastRequest.plotPointId,
          worldSettingId: promptState.lastRequest.worldSettingId,
        });
      } else {
        setLastRequest(null);
      }

      if (promptState.lastResult) {
        setResult(toPromptViewModelFromHistory(promptState.lastResult));
        setPersistedHistoryId(promptState.lastResult.id);
      } else {
        setResult(null);
        setPersistedHistoryId(null);
      }

      setHasHydratedState(true);
    }
  }, [hasHydratedState, isPromptStateLoading, promptState]);

  useEffect(() => {
    if (isPromptStateLoading || !promptState || !hasHydratedState) {
      return;
    }

    const lastRequestSnapshot = promptState.lastRequest;
    if (lastRequestSnapshot) {
      setLastRequest((previous) => {
        if (
          !previous ||
          previous.genreId !== lastRequestSnapshot.genreId ||
          previous.plotPointId !== lastRequestSnapshot.plotPointId ||
          previous.worldSettingId !== lastRequestSnapshot.worldSettingId
        ) {
          return {
            genreId: lastRequestSnapshot.genreId,
            plotPointId: lastRequestSnapshot.plotPointId,
            worldSettingId: lastRequestSnapshot.worldSettingId,
          };
        }
        return previous;
      });
    } else if (lastRequest) {
      setLastRequest(null);
    }

    if (promptState.lastResult) {
      if (persistedHistoryId !== promptState.lastResult.id) {
        setResult(toPromptViewModelFromHistory(promptState.lastResult));
        setPersistedHistoryId(promptState.lastResult.id);
      }
    } else if (persistedHistoryId !== null) {
      setResult(null);
      setPersistedHistoryId(null);
    }
  }, [
    hasHydratedState,
    isPromptStateLoading,
    lastRequest,
    persistedHistoryId,
    promptState,
  ]);

  const genreGroups = useMemo(() => {
    if (!catalogs) {
      return [] as GenreGroup[];
    }

    return buildGenreGroups(catalogs.genres);
  }, [catalogs]);

  const isGenerateDisabled =
    !selectedGenreId || !selectedPlotPointId || !selectedWorldSettingId || isActionLoading;

  const resetSelectors = () => {
    setSelectedGenreId('');
    setSelectedPlotPointId('');
    setSelectedWorldSettingId('');
  };

  const toggleControls = useCallback(() => {
    setAreControlsOpen((previous) => {
      const next = !previous;
      track('prompt_generator.controls.toggled', {
        next_open: next,
      });
      return next;
    });
  }, [track]);

  const handleGenreChange = useCallback(
    (value: string) => {
      setSelectedGenreId(value);
      persistSelectionSafely({
        genreId: value || null,
        plotPointId: selectedPlotPointId ? selectedPlotPointId : null,
        worldSettingId: selectedWorldSettingId ? selectedWorldSettingId : null,
      });
      track('prompt_generator.custom.genre_selected', {
        genre_id: value,
      });
    },
    [persistSelectionSafely, selectedPlotPointId, selectedWorldSettingId, track],
  );

  const handlePlotPointChange = useCallback(
    (value: string) => {
      setSelectedPlotPointId(value);
      persistSelectionSafely({
        genreId: selectedGenreId ? selectedGenreId : null,
        plotPointId: value || null,
        worldSettingId: selectedWorldSettingId ? selectedWorldSettingId : null,
      });
      track('prompt_generator.custom.plot_point_selected', {
        plot_point_id: value,
      });
    },
    [persistSelectionSafely, selectedGenreId, selectedWorldSettingId, track],
  );

  const handleWorldSettingChange = useCallback(
    (value: string) => {
      setSelectedWorldSettingId(value);
      persistSelectionSafely({
        genreId: selectedGenreId ? selectedGenreId : null,
        plotPointId: selectedPlotPointId ? selectedPlotPointId : null,
        worldSettingId: value || null,
      });
      track('prompt_generator.custom.world_setting_selected', {
        world_setting_id: value,
      });
    },
    [persistSelectionSafely, selectedGenreId, selectedPlotPointId, track],
  );

  const handleRandomPrompt = async () => {
    track('prompt_generator.quick_spark.requested');
    setIsActionLoading(true);
    setActionError(null);
    try {
      const data = await getRandomPrompt();
      const derivedPayload: PromptRequestBody = {
        genreId: resolveGenreOptionId(data.genre),
        plotPointId: data.plotPoint.id,
        worldSettingId: data.worldSetting.id,
      };
      setLastRequest(derivedPayload);
      setResult(data);
      resetSelectors();
      persistSelectionSafely({
        genreId: null,
        plotPointId: null,
        worldSettingId: null,
      });
      await persistPromptRun('random', { request: derivedPayload, response: data });
      track('prompt_generator.quick_spark.succeeded', {
        genre_id: data.genre.id,
        plot_point_id: data.plotPoint.id,
        world_setting_id: data.worldSetting.id,
      });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not spark a random prompt right now. Please try again in a moment.';
      setActionError(message);
      track('prompt_generator.quick_spark.failed', {
        is_api_error: error instanceof ApiError,
      });
      captureException(error, {
        source: 'prompt_generator.quick_spark',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRandomizeIntentional = () => {
    if (!catalogs) {
      track('prompt_generator.custom.randomize_blocked', {
        reason: 'missing_catalogs',
      });
      return;
    }

    const randomGenre = sampleFrom(catalogs.genres);
    const randomPlot = sampleFrom(catalogs.plotPoints);
    const randomSetting = sampleFrom(catalogs.worldSettings);

    const nextGenreId = randomGenre ? resolveGenreOptionId(randomGenre) : null;
    const nextPlotId = randomPlot ? randomPlot.id : null;
    const nextWorldId = randomSetting ? randomSetting.id : null;

    setSelectedGenreId(nextGenreId ?? '');
    setSelectedPlotPointId(nextPlotId ?? '');
    setSelectedWorldSettingId(nextWorldId ?? '');

    persistSelectionSafely({
      genreId: nextGenreId,
      plotPointId: nextPlotId,
      worldSettingId: nextWorldId,
    });

    track('prompt_generator.custom.randomize', {
      next_genre_id: nextGenreId,
      next_plot_point_id: nextPlotId,
      next_world_setting_id: nextWorldId,
    });
  };

  const executePromptRequest = async (
    payload: PromptRequestBody,
    eventBase: 'prompt_generator.custom.generate' | 'prompt_generator.regenerate',
  ) => {
    setIsActionLoading(true);
    setActionError(null);
    setLastRequest(payload);

    const baseProperties = {
      request_genre_id: payload.genreId,
      request_plot_point_id: payload.plotPointId,
      request_world_setting_id: payload.worldSettingId,
    };

    track(`${eventBase}_requested`, baseProperties);

    try {
      const data = await createPrompt(payload);
      setResult(data);
      const mutationSource: PromptResultSource =
        eventBase === 'prompt_generator.regenerate' ? 'regenerate' : 'custom';
      await persistPromptRun(mutationSource, { request: payload, response: data });
      track(`${eventBase}_succeeded`, {
        ...baseProperties,
        response_genre_id: data.genre.id,
        response_plot_point_id: data.plotPoint.id,
        response_world_setting_id: data.worldSetting.id,
      });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not create a prompt with those settings. Please try again soon.';
      setActionError(message);
      track(`${eventBase}_failed`, {
        ...baseProperties,
        is_api_error: error instanceof ApiError,
        error_message: message,
      });
      captureException(error, {
        source: eventBase,
        ...baseProperties,
        error_message: message,
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleCreatePrompt = async () => {
    if (!catalogs) {
      return;
    }

    if (!selectedGenreId || !selectedPlotPointId || !selectedWorldSettingId) {
      setActionError('Please choose a genre, plot point, and world setting before generating a prompt.');
      track('prompt_generator.custom.generate_blocked', {
        has_genre: Boolean(selectedGenreId),
        has_plot_point: Boolean(selectedPlotPointId),
        has_world_setting: Boolean(selectedWorldSettingId),
      });
      return;
    }

    const payload: PromptRequestBody = {
      genreId: selectedGenreId,
      plotPointId: selectedPlotPointId,
      worldSettingId: selectedWorldSettingId,
    };

    await executePromptRequest(payload, 'prompt_generator.custom.generate');
  };

  const handleRegenerate = async () => {
    if (!lastRequest) {
      track('prompt_generator.regenerate_blocked');
      return;
    }

    await executePromptRequest(lastRequest, 'prompt_generator.regenerate');
  };

  if (isCatalogLoading) {
    return <LoadingScene label="Preparing your writing desk…" />;
  }

  if (catalogError) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Something went wrong</CardTitle>
          <CardDescription>{catalogError}</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-foreground/70">
            Refresh the page to try again, or check back later while we restock the idea shelves.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!catalogs) {
    return null;
  }

  const currentGenre = findGenreById(catalogs.genres, selectedGenreId);
  const currentPlot = catalogs.plotPoints.find((plot) => plot.id === selectedPlotPointId);
  const currentWorld = catalogs.worldSettings.find((setting) => setting.id === selectedWorldSettingId);

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-4">
        <div className="lg:hidden">
          <Button
            className="w-full"
            variant="outline"
            onClick={toggleControls}
          >
            {areControlsOpen ? 'Hide idea builder' : 'Show idea builder'}
          </Button>
        </div>

        <section className={`space-y-4 ${areControlsOpen ? 'block' : 'hidden'} lg:block`}>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Quick spark</CardTitle>
              <CardDescription>Jump straight to a surprise prompt.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                disabled={isActionLoading}
                onClick={handleRandomPrompt}
                variant="default"
              >
                <Sparkles className="mr-2 h-4 w-4" aria-hidden /> Generate random prompt
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Custom prompt</CardTitle>
              <CardDescription>Pick the ingredients you want to explore.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground" htmlFor="genre-selector">
                  Genre
                </label>
                <Select
                  disabled={isActionLoading}
                  value={selectedGenreId || undefined}
                  onValueChange={handleGenreChange}
                >
                  <SelectTrigger id="genre-selector">
                    <SelectValue placeholder="Select a genre…" />
                  </SelectTrigger>
                  <SelectContent>
                    {genreGroups
                      .slice()
                      .sort((a, b) => a.label.localeCompare(b.label))
                      .map((group) => (
                        <SelectGroup key={group.id}>
                          <SelectLabel>{group.label}</SelectLabel>
                          {group.options.map((option) => (
                            <SelectItem key={option.id} value={option.id}>
                              {option.label}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ))}
                  </SelectContent>
                </Select>
                {currentGenre?.description ? (
                  <p className="text-xs text-foreground/70">{currentGenre.description}</p>
                ) : null}
              </div>

              <div className="space-y-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground" htmlFor="plot-point">
                    Plot point
                  </label>
                  <Select
                    disabled={isActionLoading}
                    value={selectedPlotPointId || undefined}
                    onValueChange={handlePlotPointChange}
                  >
                    <SelectTrigger id="plot-point">
                      <SelectValue placeholder="Choose a plot turn…" />
                    </SelectTrigger>
                    <SelectContent>
                      {catalogs.plotPoints
                        .slice()
                        .sort((a, b) => resolvePlotPointLabel(a).localeCompare(resolvePlotPointLabel(b)))
                        .map((plot) => (
                          <SelectItem key={plot.id} value={plot.id}>
                            {resolvePlotPointLabel(plot)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  {currentPlot?.premise ? (
                    <p className="text-xs text-foreground/70">{currentPlot.premise}</p>
                  ) : null}
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground" htmlFor="world-setting">
                    World setting
                  </label>
                  <Select
                    disabled={isActionLoading}
                    value={selectedWorldSettingId || undefined}
                    onValueChange={handleWorldSettingChange}
                  >
                    <SelectTrigger id="world-setting">
                      <SelectValue placeholder="Select a backdrop…" />
                    </SelectTrigger>
                    <SelectContent>
                      {catalogs.worldSettings
                        .slice()
                        .sort((a, b) => resolveWorldLabel(a).localeCompare(resolveWorldLabel(b)))
                        .map((setting) => (
                          <SelectItem key={setting.id} value={setting.id}>
                            {resolveWorldLabel(setting)}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                  {currentWorld?.description ? (
                    <p className="text-xs text-foreground/70">{currentWorld.description}</p>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  disabled={isActionLoading}
                  onClick={handleRandomizeIntentional}
                >
                  <Shuffle className="mr-2 h-4 w-4" aria-hidden /> Randomize
                </Button>
                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={isGenerateDisabled}
                  onClick={handleCreatePrompt}
                  variant="default"
                >
                  Generate
                </Button>
              </div>
              {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}
            </CardContent>
          </Card>
        </section>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader className="gap-4 sm:flex sm:flex-row sm:items-start sm:justify-between">
            <p className="text-sm text-foreground/70">
              {result
                ? 'Here’s the spark we shaped—let it lead you into the page.'
                : 'Stir the controls to conjure a story seed, then follow it where it goes.'}
            </p>
            <Button
              type="button"
              className="w-full sm:w-auto"
              disabled={isActionLoading || !lastRequest}
              onClick={handleRegenerate}
              variant="default"
            >
              Regenerate
            </Button>
          </CardHeader>
          <CardContent>
            {isActionLoading ? (
              <LoadingScene className="py-10" label="Weaving narrative threads…" />
            ) : actionError && !result ? (
              <p className="text-sm text-red-600">{actionError}</p>
            ) : result ? (
              <div className="space-y-6">
                <div className="flex flex-wrap gap-2">
                  <Badge>{result.genre.name}</Badge>
                  <Badge variant="outline">{resolvePlotPointLabel(result.plotPoint)}</Badge>
                  <Badge variant="outline">{resolveWorldLabel(result.worldSetting)}</Badge>
                </div>
                <div className="space-y-5">
                  <p className="font-display text-xl leading-tight text-foreground">
                    {result.prompt.title}
                  </p>
                  <p className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm leading-relaxed text-foreground/90">
                    {result.prompt.prompt}
                  </p>
                  {result.prompt.hint ? (
                    <p className="rounded-lg border border-border/60 bg-muted/20 p-4 text-sm italic text-foreground/75">
                      {result.prompt.hint}
                    </p>
                  ) : null}
                </div>
              </div>
            ) : (
              <p className="text-sm text-foreground/70">
                When inspiration arrives it will unfurl here, ready for the page you’ll write below.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
