'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Shuffle, Sparkles } from 'lucide-react';

import {
  ApiError,
  createStorySpark,
  getGenres,
  getPlotPoints,
  getRandomStorySpark,
  getWorldSettings,
  type StorySparkGenreSummary,
} from '@/lib/api/client';
import type {
  GenerateStorySparkResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-spark-generator';
import type { StorySparkRequestBody } from '@writers-block/api/src/storySpark/contract';

import type { CaptureOptions, Properties } from 'posthog-js';
import { usePostHog } from 'posthog-js/react';

import { LoadingScene } from './loading-scene';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import type { CatalogGroup } from './catalog/prompt-catalog-select';
import {
  buildGenreGroups,
  buildPlotPointOptions,
  buildWorldSettingOptions,
  resolvePlotPointLabel,
  resolveWorldLabel,
} from './catalog/catalog-utils';
import { PromptCatalogSelect } from './catalog/prompt-catalog-select';

interface CatalogState {
  readonly genres: readonly Genre[];
  readonly plotPoints: readonly PlotPoint[];
  readonly worldSettings: readonly WorldSetting[];
}

interface StorySparkViewModel {
  readonly storySpark: GenerateStorySparkResult;
  readonly genre: StorySparkGenreSummary;
  readonly plotPoint: PlotPoint;
  readonly worldSetting: WorldSetting;
}

const resolveGenreOptionId = (genre: Genre) => genre.id;
const resolveGenreLabel = (genre: Genre) => genre.name;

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

export const StorySparkGenerator = () => {
  const [catalogs, setCatalogs] = useState<CatalogState | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);

  const [selectedGenreId, setSelectedGenreId] = useState('');
  const [selectedPlotPointId, setSelectedPlotPointId] = useState('');
  const [selectedWorldSettingId, setSelectedWorldSettingId] = useState('');

  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [result, setResult] = useState<StorySparkViewModel | null>(null);
  const [lastRequest, setLastRequest] = useState<StorySparkRequestBody | null>(null);
  const [areControlsOpen, setAreControlsOpen] = useState(false);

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

  useEffect(() => {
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
          track('story_spark_generator.catalogs.loaded', {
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
          track('story_spark_generator.catalogs.failed', {
            is_api_error: error instanceof ApiError,
          });
          captureException(error, {
            source: 'story_spark_generator.catalogs',
          });
        }
      } finally {
        if (!cancelled) {
          setIsCatalogLoading(false);
        }
      }
    };

    void fetchCatalogs();

    return () => {
      cancelled = true;
    };
  }, [captureException, track]);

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

  const genreGroups = useMemo(() => {
    if (!catalogs) {
      return [] as CatalogGroup[];
    }

    return buildGenreGroups(catalogs.genres);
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
      track('story_spark_generator.controls.toggled', {
        next_open: next,
      });
      return next;
    });
  }, [track]);

  const handleGenreChange = useCallback(
    (value: string) => {
      setSelectedGenreId(value);
      track('story_spark_generator.custom.genre_selected', {
        genre_id: value,
      });
    },
    [track],
  );

  const handlePlotPointChange = useCallback(
    (value: string) => {
      setSelectedPlotPointId(value);
      track('story_spark_generator.custom.plot_point_selected', {
        plot_point_id: value,
      });
    },
    [track],
  );

  const handleWorldSettingChange = useCallback(
    (value: string) => {
      setSelectedWorldSettingId(value);
      track('story_spark_generator.custom.world_setting_selected', {
        world_setting_id: value,
      });
    },
    [track],
  );

  const handleRandomStorySpark = async () => {
    track('story_spark_generator.quick_spark.requested');
    setIsActionLoading(true);
    setActionError(null);
    try {
      const data = await getRandomStorySpark();
      const derivedPayload: StorySparkRequestBody = {
        genreId: resolveGenreOptionId(data.genre),
        plotPointId: data.plotPoint.id,
        worldSettingId: data.worldSetting.id,
      };
      setLastRequest(derivedPayload);
      setResult({
        storySpark: data.storySpark,
        genre: data.genre,
        plotPoint: data.plotPoint,
        worldSetting: data.worldSetting,
      });
      resetSelectors();
      track('story_spark_generator.quick_spark.succeeded', {
        genre_id: data.genre.id,
        plot_point_id: data.plotPoint.id,
        world_setting_id: data.worldSetting.id,
      });
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not spark a random idea right now. Please try again in a moment.';
      setActionError(message);
      track('story_spark_generator.quick_spark.failed', {
        is_api_error: error instanceof ApiError,
      });
      captureException(error, {
        source: 'story_spark_generator.quick_spark',
      });
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRandomizeIntentional = () => {
    if (!catalogs) {
      track('story_spark_generator.custom.randomize_blocked', {
        reason: 'missing_catalogs',
      });
      return;
    }

    const randomGenre = sampleFrom(catalogs.genres);
    const randomPlot = sampleFrom(catalogs.plotPoints);
    const randomSetting = sampleFrom(catalogs.worldSettings);

    if (randomGenre) {
      setSelectedGenreId(resolveGenreOptionId(randomGenre));
    }
    if (randomPlot) {
      setSelectedPlotPointId(randomPlot.id);
    }
    if (randomSetting) {
      setSelectedWorldSettingId(randomSetting.id);
    }

    track('story_spark_generator.custom.randomize', {
      next_genre_id: randomGenre ? resolveGenreOptionId(randomGenre) : null,
      next_plot_point_id: randomPlot ? randomPlot.id : null,
      next_world_setting_id: randomSetting ? randomSetting.id : null,
    });
  };

  const executeStorySparkRequest = async (
    payload: StorySparkRequestBody,
    eventBase: 'story_spark_generator.custom.generate' | 'story_spark_generator.regenerate',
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
      const data = await createStorySpark(payload);
      setResult({
        storySpark: data.storySpark,
        genre: data.genre,
        plotPoint: data.plotPoint,
        worldSetting: data.worldSetting,
      });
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
          : 'We could not forge a story spark with those settings. Please try again soon.';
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

  const handleCreateStorySpark = async () => {
    if (!catalogs) {
      return;
    }

    if (!selectedGenreId || !selectedPlotPointId || !selectedWorldSettingId) {
      setActionError(
        'Please choose a genre, plot point, and world setting before generating a story spark.',
      );
      track('story_spark_generator.custom.generate_blocked', {
        has_genre: Boolean(selectedGenreId),
        has_plot_point: Boolean(selectedPlotPointId),
        has_world_setting: Boolean(selectedWorldSettingId),
      });
      return;
    }

    const payload: StorySparkRequestBody = {
      genreId: selectedGenreId,
      plotPointId: selectedPlotPointId,
      worldSettingId: selectedWorldSettingId,
    };

    await executeStorySparkRequest(payload, 'story_spark_generator.custom.generate');
  };

  const handleRegenerate = async () => {
    if (!lastRequest) {
      track('story_spark_generator.regenerate_blocked');
      return;
    }

    await executeStorySparkRequest(lastRequest, 'story_spark_generator.regenerate');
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
  const currentWorld = catalogs.worldSettings.find(
    (setting) => setting.id === selectedWorldSettingId,
  );

  return (
    <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-4">
        <div className="lg:hidden">
          <Button className="w-full" variant="outline" onClick={toggleControls}>
            {areControlsOpen ? 'Hide idea builder' : 'Show idea builder'}
          </Button>
        </div>

        <section className={`space-y-4 ${areControlsOpen ? 'block' : 'hidden'} lg:block`}>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Quick spark</CardTitle>
              <CardDescription>Jump straight to a surprise spark.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                className="w-full"
                disabled={isActionLoading}
                onClick={() => {
                  void handleRandomStorySpark();
                }}
                variant="default"
              >
                <Sparkles className="mr-2 h-4 w-4" aria-hidden /> Generate random spark
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Custom spark</CardTitle>
              <CardDescription>Pick the ingredients you want to explore.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <PromptCatalogSelect
                id="genre-selector"
                label="Genre"
                placeholder="Select a genre…"
                value={selectedGenreId || undefined}
                onValueChange={handleGenreChange}
                disabled={isActionLoading}
                groups={[...genreGroups].sort((a, b) => a.label.localeCompare(b.label))}
                helperText={currentGenre?.description ?? null}
              />

              <div className="space-y-4">
                <PromptCatalogSelect
                  id="plot-point"
                  label="Plot point"
                  placeholder="Choose a plot turn…"
                  value={selectedPlotPointId || undefined}
                  onValueChange={handlePlotPointChange}
                  disabled={isActionLoading}
                  options={plotPointOptions}
                  helperText={currentPlot?.premise ?? null}
                />
                <PromptCatalogSelect
                  id="world-setting"
                  label="World setting"
                  placeholder="Select a backdrop…"
                  value={selectedWorldSettingId || undefined}
                  onValueChange={handleWorldSettingChange}
                  disabled={isActionLoading}
                  options={worldSettingOptions}
                  helperText={currentWorld?.description ?? null}
                />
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
                  onClick={() => {
                    void handleCreateStorySpark();
                  }}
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
              onClick={() => {
                void handleRegenerate();
              }}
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
                    {result.storySpark.title}
                  </p>
                  <p className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm leading-relaxed text-foreground/90">
                    {result.storySpark.spark}
                  </p>
                  {result.storySpark.hint ? (
                    <p className="rounded-lg border border-border/60 bg-muted/20 p-4 text-sm italic text-foreground/75">
                      {result.storySpark.hint}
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
