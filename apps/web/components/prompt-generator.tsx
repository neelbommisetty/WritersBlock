'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, Shuffle, Sparkles } from 'lucide-react';

import {
  ApiError,
  createPrompt,
  getGenres,
  getPlotPoints,
  getRandomPrompt,
  getWorldSettings,
  type PromptGenreSummary,
} from '@/lib/api/client';
import type {
  GeneratePromptResult,
  Genre,
  PlotPoint,
  WorldSetting,
} from '@writers-block/story-prompt-generator';

import { LoadingScene } from './loading-scene';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Select } from './ui/select';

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
  if (genre.genre && genre.genre.trim().length > 0) {
    return genre.genre;
  }

  if (genre.id) {
    const [group] = genre.id.split('.');
    return group ?? genre.id;
  }

  return 'general';
};

const resolveGenreLabel = (genre: Genre) => genre.name ?? genre.genre ?? genre.id ?? 'Mystery';

const buildGenreGroups = (genres: readonly Genre[]): GenreGroup[] => {
  const map = new Map<string, { id: string; label: string; options: GenreOption[] }>();

  genres.forEach((genre) => {
    const groupId = resolveGenreGroupId(genre);
    const option: GenreOption = {
      id: genre.id ?? resolveGenreLabel(genre).toLowerCase().replace(/\s+/g, '-'),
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
  return genres.find((genre) => (genre.id ?? '') === id) ?? genres.find((genre) => resolveGenreLabel(genre) === id);
};

const resolveWorldLabel = (world: WorldSetting) => world.name ?? world.setting ?? world.id ?? 'Unknown setting';

const resolvePlotPointLabel = (plot: PlotPoint) => plot.plotPoint ?? plot.id;

export const PromptGenerator = () => {
  const [catalogs, setCatalogs] = useState<CatalogState | null>(null);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [isCatalogLoading, setIsCatalogLoading] = useState(true);

  const [selectedGenreId, setSelectedGenreId] = useState('');
  const [selectedSubgenreId, setSelectedSubgenreId] = useState('');
  const [selectedPlotPointId, setSelectedPlotPointId] = useState('');
  const [selectedWorldSettingId, setSelectedWorldSettingId] = useState('');

  const [isIntentionalOpen, setIsIntentionalOpen] = useState(false);
  const [isActionLoading, setIsActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [result, setResult] = useState<PromptViewModel | null>(null);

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
        }
      } catch (error) {
        if (!cancelled) {
          const message =
            error instanceof ApiError
              ? error.message
              : 'We could not load the catalogs. Please try again soon.';
          setCatalogError(message);
        }
      } finally {
        if (!cancelled) {
          setIsCatalogLoading(false);
        }
      }
    };

    fetchCatalogs();

    return () => {
      cancelled = true;
    };
  }, []);

  const genreGroups = useMemo(() => {
    if (!catalogs) {
      return [] as GenreGroup[];
    }

    return buildGenreGroups(catalogs.genres);
  }, [catalogs]);

  const subgenreOptions = useMemo(() => {
    return genreGroups.find((group) => group.id === selectedGenreId)?.options ?? [];
  }, [genreGroups, selectedGenreId]);

  useEffect(() => {
    if (selectedSubgenreId && !subgenreOptions.some((option) => option.id === selectedSubgenreId)) {
      setSelectedSubgenreId('');
    }
  }, [subgenreOptions, selectedSubgenreId]);

  const isGenerateDisabled =
    !selectedGenreId || !selectedSubgenreId || !selectedPlotPointId || !selectedWorldSettingId || isActionLoading;

  const resetSelectors = () => {
    setSelectedGenreId('');
    setSelectedSubgenreId('');
    setSelectedPlotPointId('');
    setSelectedWorldSettingId('');
  };

  const handleRandomPrompt = async () => {
    setIsActionLoading(true);
    setActionError(null);
    try {
      const data = await getRandomPrompt();
      setResult(data);
      resetSelectors();
      setIsIntentionalOpen(false);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not spark a random prompt right now. Please try again in a moment.';
      setActionError(message);
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleRandomizeIntentional = () => {
    if (!catalogs) {
      return;
    }

    const randomGenre = sampleFrom(catalogs.genres);
    const randomPlot = sampleFrom(catalogs.plotPoints);
    const randomSetting = sampleFrom(catalogs.worldSettings);

    if (randomGenre) {
      const groupId = resolveGenreGroupId(randomGenre);
      setSelectedGenreId(groupId);
      setSelectedSubgenreId(randomGenre.id ?? resolveGenreLabel(randomGenre));
    }
    if (randomPlot) {
      setSelectedPlotPointId(randomPlot.id);
    }
    if (randomSetting) {
      setSelectedWorldSettingId(randomSetting.id ?? resolveWorldLabel(randomSetting));
    }
    setIsIntentionalOpen(true);
  };

  const handleCreatePrompt = async () => {
    if (!catalogs) {
      return;
    }

    if (!selectedSubgenreId || !selectedPlotPointId || !selectedWorldSettingId) {
      setActionError('Please choose a genre, plot point, and world setting before generating a prompt.');
      return;
    }

    setIsActionLoading(true);
    setActionError(null);

    try {
      const payload = {
        genreId: selectedSubgenreId,
        plotPointId: selectedPlotPointId,
        worldSettingId: selectedWorldSettingId,
      };

      const data = await createPrompt(payload);
      setResult(data);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? error.message
          : 'We could not create a prompt with those settings. Please try again soon.';
      setActionError(message);
    } finally {
      setIsActionLoading(false);
    }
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

  const currentGenre = findGenreById(catalogs.genres, selectedSubgenreId);
  const currentPlot = catalogs.plotPoints.find((plot) => plot.id === selectedPlotPointId);
  const currentWorld = catalogs.worldSettings.find(
    (setting) => (setting.id ?? resolveWorldLabel(setting)) === selectedWorldSettingId,
  );

  return (
    <div className="space-y-10">
      <header className="space-y-3 text-center sm:text-left">
        <h1 className="font-display text-3xl sm:text-4xl">Summon a story spark</h1>
        <p className="text-base text-foreground/80">
          Roll the dice for a surprise prompt or dial in the exact ingredients for your next writing session.
        </p>
      </header>

      <div className="flex flex-col gap-4 rounded-xl border border-border/70 bg-background/80 p-4 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Button className="w-full sm:w-auto" disabled={isActionLoading} onClick={handleRandomPrompt}>
            <Sparkles className="mr-2 h-4 w-4" aria-hidden />
            Generate random prompt
          </Button>
          <p className="text-sm text-foreground/70">
            Choose your own genre, plot point, and world setting.
          </p>
        </div>

        <div className="rounded-lg border border-border/60 bg-background/60">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left text-sm font-medium"
            onClick={() => setIsIntentionalOpen((open) => !open)}
            aria-expanded={isIntentionalOpen}
            aria-controls="prompt-generator-intentional-controls"
          >
            <span>Customize prompt details</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${isIntentionalOpen ? 'rotate-180' : ''}`}
              aria-hidden
            />
          </button>
          {isIntentionalOpen ? (
            <div
              id="prompt-generator-intentional-controls"
              className="space-y-6 border-t border-border/60 px-4 py-4 sm:px-5 sm:py-6"
            >
              <div className="grid gap-4 sm:grid-cols-1 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground" htmlFor="genre-group">
                    Genre
                  </label>
                  <Select
                    id="genre-group"
                    disabled={isActionLoading}
                    value={selectedGenreId}
                    onChange={(event) => {
                      setSelectedGenreId(event.target.value);
                      setSelectedSubgenreId('');
                    }}
                  >
                    <option value="" disabled>
                      Select a genre family…
                    </option>
                    {genreGroups
                      .slice()
                      .sort((a, b) => a.label.localeCompare(b.label))
                      .map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.label}
                        </option>
                      ))}
                  </Select>
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground" htmlFor="genre-subgenre">
                    Subgenre
                  </label>
                  <Select
                    id="genre-subgenre"
                    disabled={isActionLoading || !selectedGenreId || subgenreOptions.length === 0}
                    value={selectedSubgenreId}
                    onChange={(event) => setSelectedSubgenreId(event.target.value)}
                  >
                    <option value="" disabled>
                      {selectedGenreId ? 'Select a subgenre…' : 'Choose a genre first…'}
                    </option>
                    {subgenreOptions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                  {currentGenre?.description ? (
                    <p className="text-xs text-foreground/70">{currentGenre.description}</p>
                  ) : null}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-1 md:grid-cols-2">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-foreground" htmlFor="plot-point">
                    Plot point
                  </label>
                  <Select
                    id="plot-point"
                    disabled={isActionLoading}
                    value={selectedPlotPointId}
                    onChange={(event) => setSelectedPlotPointId(event.target.value)}
                  >
                    <option value="" disabled>
                      Choose a plot turn…
                    </option>
                    {catalogs.plotPoints
                      .slice()
                      .sort((a, b) => resolvePlotPointLabel(a).localeCompare(resolvePlotPointLabel(b)))
                      .map((plot) => (
                        <option key={plot.id} value={plot.id}>
                          {resolvePlotPointLabel(plot)}
                        </option>
                      ))}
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
                    id="world-setting"
                    disabled={isActionLoading}
                    value={selectedWorldSettingId}
                    onChange={(event) => setSelectedWorldSettingId(event.target.value)}
                  >
                    <option value="" disabled>
                      Select a backdrop…
                    </option>
                    {catalogs.worldSettings
                      .slice()
                      .sort((a, b) => resolveWorldLabel(a).localeCompare(resolveWorldLabel(b)))
                      .map((setting) => {
                        const value = setting.id ?? resolveWorldLabel(setting);
                        return (
                          <option key={value} value={value}>
                            {resolveWorldLabel(setting)}
                          </option>
                        );
                      })}
                  </Select>
                  {currentWorld?.description ? (
                    <p className="text-xs text-foreground/70">{currentWorld.description}</p>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full sm:w-auto"
                  disabled={isActionLoading}
                  onClick={handleRandomizeIntentional}
                >
                  <Shuffle className="mr-2 h-4 w-4" aria-hidden /> Randomize settings
                </Button>
                <Button
                  type="button"
                  className="w-full sm:w-auto"
                  disabled={isGenerateDisabled}
                  onClick={handleCreatePrompt}
                >
                  Generate prompt
                </Button>
              </div>
              {actionError ? <p className="text-sm text-red-600">{actionError}</p> : null}
            </div>
          ) : null}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Results</CardTitle>
          <CardDescription>
            {result
              ? 'Here is your freshly minted prompt. Save it, expand it, or spin up another inspiration.'
              : 'Run a random or intentional prompt to see your story ingredients take shape.'}
          </CardDescription>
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
              <div className="space-y-4">
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground/60">Title</h3>
                  <p className="font-display text-xl">{result.prompt.title}</p>
                </section>
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground/60">Story prompt</h3>
                  <p className="rounded-lg border border-border/60 bg-muted/40 p-4 text-sm leading-relaxed text-foreground/90">
                    {result.prompt.prompt}
                  </p>
                </section>
                <section className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-foreground/60">Hint</h3>
                  <p className="rounded-lg border border-border/60 bg-muted/30 p-4 text-sm leading-relaxed text-foreground/80">
                    {result.prompt.hint}
                  </p>
                </section>
              </div>
            </div>
          ) : (
            <p className="text-sm text-foreground/70">
              Use the buttons above to generate a story prompt. Your selections and the response will appear here.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
