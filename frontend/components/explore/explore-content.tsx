"use client";
import { useCallback, useEffect, useMemo, useState } from "react";

import {
  fetchExploreStories,
  fetchStory,
  fetchTrendingStories,
  recordStoryView
} from "@/lib/api";
import type { GenreFilter, StoryExploreItem, StoryRead, TrendingStoriesResponse } from "@/lib/types";
import { useWritersBlock } from "@/components/providers/writersblock-provider";
import { useTranslations } from "@/components/providers/translation-provider";

type SortOption = {
  value: string;
  label: string;
};

const MAX_EXCERPT_LINES = 3;

function formatScore(value?: number | null): string {
  if (value === undefined || value === null || Number.isNaN(value)) {
    return "—";
  }
  return Math.round(value).toString();
}

function formatViews(count: number): string {
  return new Intl.NumberFormat().format(count);
}

const NSFW_STORAGE_KEY = "writersblock_nsfw_confirmed";

export default function ExploreContent(): JSX.Element {
  const { token, user, loading: authLoading } = useWritersBlock();
  const t = useTranslations();

  const [stories, setStories] = useState<StoryExploreItem[]>([]);
  const [genreFilters, setGenreFilters] = useState<GenreFilter[]>([]);
  const [selectedGenre, setSelectedGenre] = useState<string>("");
  const [sort, setSort] = useState<string>("objective");
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [trending, setTrending] = useState<TrendingStoriesResponse | null>(null);
  const [trendingLoading, setTrendingLoading] = useState(false);

  const [previewStory, setPreviewStory] = useState<StoryExploreItem | null>(null);
  const [activeStory, setActiveStory] = useState<StoryRead | null>(null);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [storyLoading, setStoryLoading] = useState(false);
  const [pendingNsfwStory, setPendingNsfwStory] = useState<StoryExploreItem | null>(null);
  const [showNsfwPrompt, setShowNsfwPrompt] = useState(false);
  const [hasConfirmedNsfw, setHasConfirmedNsfw] = useState<boolean>(() => {
    if (typeof window === "undefined") {
      return false;
    }
    return window.localStorage.getItem(NSFW_STORAGE_KEY) === "true";
  });

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    setHasConfirmedNsfw(window.localStorage.getItem(NSFW_STORAGE_KEY) === "true");
  }, []);

  const sortOptions: SortOption[] = useMemo(
    () => [
      {
        value: "objective",
        label: t("explore.sort.objective", "Top objective score")
      },
      {
        value: "views",
        label: t("explore.sort.views", "Most viewed")
      },
      {
        value: "recent",
        label: t("explore.sort.recent", "Recently updated")
      }
    ],
    [t]
  );

  const loadStories = useCallback(async () => {
    if (!token) {
      return;
    }
    setStoriesLoading(true);
    setError(null);

    try {
      const response = await fetchExploreStories(token, {
        genre: selectedGenre || undefined,
        sort,
        include_nsfw: user?.allow_nsfw ?? false
      });
      setStories(response.items);
      setGenreFilters(response.available_genres);
    } catch (err) {
      console.error("Failed to load explore stories", err);
      setError(
        err instanceof Error
          ? err.message
          : t("explore.error.generic", "Unable to load stories. Please try again.")
      );
    } finally {
      setStoriesLoading(false);
    }
  }, [token, selectedGenre, sort, t, user?.allow_nsfw]);

  const loadTrending = useCallback(async () => {
    if (!token) {
      return;
    }
    setTrendingLoading(true);
    try {
      const data = await fetchTrendingStories(token, {
        include_nsfw: user?.allow_nsfw ?? false
      });
      setTrending(data);
    } catch (err) {
      console.error("Failed to load trending stories", err);
    } finally {
      setTrendingLoading(false);
    }
  }, [token, user?.allow_nsfw]);

  useEffect(() => {
    void loadStories();
  }, [loadStories]);

  useEffect(() => {
    void loadTrending();
  }, [loadTrending]);

  const combinedGenres = useMemo(() => {
    const allLabel = t("explore.genre.all", "All genres");
    const totalCount = genreFilters.reduce((sum, item) => sum + item.story_count, 0);
    return [
      { key: "", label: allLabel, story_count: totalCount },
      ...genreFilters
    ];
  }, [genreFilters, t]);

  const trendingLabels = useMemo(
    () => ({
      day: t("explore.trending.day", "Past 24 hours"),
      week: t("explore.trending.week", "Past 7 days"),
      month: t("explore.trending.month", "Past 30 days")
    }),
    [t]
  );

  const nsfwLabel = useMemo(() => t("nsfw.tag", "NSFW"), [t]);

  const openStory = useCallback(
    async (story: StoryExploreItem) => {
      if (!token) {
        return;
      }

      setPreviewStory(story);
      setPendingNsfwStory(null);
      setShowNsfwPrompt(false);
      setActiveStory(null);
      setStoryError(null);
      setStoryLoading(true);

      try {
        const fullStory = await fetchStory(token, story.id);
        setActiveStory(fullStory);
        await recordStoryView(token, story.id);
        setStories((previous) =>
          previous.map((item) =>
            item.id === story.id ? { ...item, view_count: item.view_count + 1 } : item
          )
        );
        setPreviewStory((current) =>
          current && current.id === story.id
            ? { ...current, view_count: current.view_count + 1 }
            : current
        );
        void loadTrending();
      } catch (err) {
        console.error("Failed to open story", err);
        const defaultMessage = t("explore.error.story", "Unable to load the selected story.");
        if (err instanceof Error && /age restricted/i.test(err.message)) {
          setStoryError(t("explore.error.nsfwDisabled", "Enable NSFW mode in settings to view this story."));
        } else {
          setStoryError(err instanceof Error ? err.message : defaultMessage);
        }
      } finally {
        setStoryLoading(false);
      }
    },
    [loadTrending, t, token]
  );

  const handleStoryClick = useCallback(
    (story: StoryExploreItem) => {
      if (!token) {
        return;
      }
      setError(null);
      if (story.is_nsfw && !user?.allow_nsfw) {
        setError(t("explore.error.nsfwDisabled", "Enable NSFW mode in settings to view this story."));
        setPreviewStory(null);
        setActiveStory(null);
        return;
      }
      if (story.is_nsfw && !hasConfirmedNsfw) {
        setPendingNsfwStory(story);
        setShowNsfwPrompt(true);
        return;
      }
      void openStory(story);
    },
    [hasConfirmedNsfw, openStory, t, token, user?.allow_nsfw]
  );

  const confirmNsfwAccess = useCallback(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(NSFW_STORAGE_KEY, "true");
    }
    setHasConfirmedNsfw(true);
    setShowNsfwPrompt(false);
    const story = pendingNsfwStory;
    setPendingNsfwStory(null);
    if (story) {
      void openStory(story);
    }
  }, [openStory, pendingNsfwStory]);

  const cancelNsfwPrompt = useCallback(() => {
    setShowNsfwPrompt(false);
    setPendingNsfwStory(null);
  }, []);

  const closeStory = useCallback(() => {
    setPreviewStory(null);
    setActiveStory(null);
    setStoryError(null);
  }, []);

  const isInitialising = authLoading || (storiesLoading && stories.length === 0);

  return (
    <div className="space-y-10">
      <header className="flex flex-col gap-6 rounded-3xl border border-slate-800 bg-slate-900/60 p-8 shadow-xl shadow-black/20 md:flex-row md:items-center md:justify-between">
        <div className="space-y-3">
          <h1 className="text-3xl font-bold text-white sm:text-4xl">
            {t("explore.title", "Explore community stories")}
          </h1>
          <p className="max-w-2xl text-sm text-slate-300 sm:text-base">
            {t(
              "explore.subtitle",
              "Browse public stories from fellow writers, filter by genre, and discover what readers are loving right now."
            )}
          </p>
        </div>
        <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-end md:w-auto">
          <label className="flex flex-col text-sm text-slate-300">
            <span className="mb-1 font-semibold uppercase tracking-wide text-slate-400">
              {t("explore.filters.genre", "Genre")}
            </span>
            <select
              value={selectedGenre}
              onChange={(event) => setSelectedGenre(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white shadow-inner focus:border-brand focus:outline-none"
            >
              {combinedGenres.map((genre) => (
                <option key={genre.key || "all"} value={genre.key}>
                  {genre.label} {genre.story_count ? `(${genre.story_count})` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col text-sm text-slate-300">
            <span className="mb-1 font-semibold uppercase tracking-wide text-slate-400">
              {t("explore.filters.sort", "Sort by")}
            </span>
            <select
              value={sort}
              onChange={(event) => setSort(event.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-2 text-sm text-white shadow-inner focus:border-brand focus:outline-none"
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </header>

      <section className="space-y-6">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold text-white">
            {t("explore.trending.heading", "Trending stories")}
          </h2>
          {trendingLoading && (
            <span className="text-xs uppercase tracking-wide text-slate-400">
              {t("explore.loading", "Loading…")}
            </span>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {(["day", "week", "month"] as const).map((period) => {
            const items = trending?.[period] ?? [];

            return (
              <div
                key={period}
                className="flex flex-col gap-3 rounded-3xl border border-slate-800 bg-slate-900/50 p-5"
              >
                <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-400">
                  {trendingLabels[period]}
                </h3>
                {items.length === 0 ? (
                  <p className="text-sm text-slate-400">
                    {t("explore.trending.empty", "Not enough views yet to determine a trend.")}
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {items.map((story, index) => (
                      <li key={`${period}-${story.id}`}>
                        <button
                          type="button"
                          onClick={() => handleStoryClick(story)}
                          className="w-full rounded-2xl border border-transparent bg-slate-900/60 px-4 py-3 text-left transition hover:border-brand hover:bg-slate-900"
                        >
                          <div className="flex items-baseline justify-between gap-4">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold text-white">
                                {index + 1}. {story.title}
                              </span>
                              {story.is_nsfw && (
                                <span className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-300">
                                  {nsfwLabel}
                                </span>
                              )}
                            </div>
                            <span className="text-xs font-medium uppercase tracking-wide text-brand">
                              {formatViews(story.period_view_count)} {t("explore.views", "views")}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400">
                            {story.genre_text ?? t("explore.genre.unknown", "Original concept")}
                          </p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-semibold text-white">
            {t("explore.community.heading", "Community library")}
          </h2>
          {storiesLoading && (
            <span className="text-xs uppercase tracking-wide text-slate-400">
              {t("explore.loading", "Loading…")}
            </span>
          )}
        </div>

        {error && (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {isInitialising ? (
          <div className="rounded-3xl border border-slate-800 bg-slate-900/40 p-10 text-center text-slate-400">
            {t("explore.initialising", "Preparing personalised recommendations…")}
          </div>
        ) : stories.length === 0 ? (
          <div className="rounded-3xl border border-slate-800 bg-slate-900/40 p-10 text-center text-slate-400">
            {t("explore.empty", "No public stories match your filters yet. Try another genre or encourage peers to share their work!")}
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {stories.map((story) => (
              <button
                type="button"
                key={story.id}
                onClick={() => handleStoryClick(story)}
                className="group flex h-full flex-col gap-4 rounded-3xl border border-slate-800 bg-slate-900/50 p-6 text-left transition hover:border-brand hover:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xl font-semibold text-white group-hover:text-brand-light">
                      {story.title}
                    </h3>
                    {story.is_nsfw && (
                      <span className="rounded-full bg-rose-500/10 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-rose-300">
                        {nsfwLabel}
                      </span>
                    )}
                  </div>
                  <span className="rounded-full bg-brand/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-brand">
                    {formatScore(story.overall_score)}
                    <span className="ml-1 text-[10px] text-slate-400">
                      {t("explore.score", "score")}
                    </span>
                  </span>
                </div>
                <p className="text-sm text-slate-400">
                  {t("explore.byline", "by {{author}}").replace("{{author}}", story.author_name)}
                  {story.genre_text ? ` · ${story.genre_text}` : ""}
                </p>
                <p
                  className="overflow-hidden text-sm text-slate-300"
                  style={{
                    display: "-webkit-box",
                    WebkitLineClamp: String(MAX_EXCERPT_LINES),
                    WebkitBoxOrient: "vertical"
                  }}
                >
                  {story.excerpt}
                </p>
                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
                  <span>
                    {formatViews(story.view_count)} {t("explore.views", "views")}
                  </span>
                  <span>•</span>
                  <span>
                    {t("explore.updated", "Updated")} {new Date(story.updated_at).toLocaleDateString()}
                  </span>
                  <span>•</span>
                  <span>
                    {t("explore.language", "Language")}: {story.language.toUpperCase()}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                  <span className="rounded-full border border-slate-700 px-2 py-1">
                    {t("explore.readability", "Readability")} {formatScore(story.readability_score)}
                  </span>
                  <span className="rounded-full border border-slate-700 px-2 py-1">
                    {t("explore.style", "Style")} {formatScore(story.style_score)}
                  </span>
                  <span className="rounded-full border border-slate-700 px-2 py-1">
                    {t("explore.grammar", "Grammar")} {formatScore(story.grammar_score)}
                  </span>
                  <span className="rounded-full border border-slate-700 px-2 py-1">
                    {t("explore.promptAdherence", "Prompt fit")} {formatScore(story.prompt_adherence_score)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {(previewStory || storyLoading) && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 px-4 py-10">
          <div className="relative flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-800 bg-slate-950 shadow-2xl">
            <button
              type="button"
              onClick={closeStory}
              className="absolute right-4 top-4 rounded-full border border-slate-700 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:border-brand hover:text-white"
            >
              {t("explore.close", "Close")}
            </button>
            <div className="space-y-3 border-b border-slate-800 bg-slate-900/60 px-6 py-6 pr-24">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="text-2xl font-semibold text-white">
                  {activeStory?.title ?? previewStory?.title ?? t("explore.loadingStory", "Loading story…")}
                </h3>
                {(activeStory?.is_nsfw || previewStory?.is_nsfw) && (
                  <span className="rounded-full bg-rose-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-rose-300">
                    {nsfwLabel}
                  </span>
                )}
              </div>
              <p className="text-sm text-slate-400">
                {previewStory
                  ? t("explore.byline", "by {{author}}").replace("{{author}}", previewStory.author_name)
                  : ""}
              </p>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-6 text-sm text-slate-200">
              {storyLoading && !activeStory ? (
                <p>{t("explore.loadingStory", "Loading story…")}</p>
              ) : storyError ? (
                <p className="text-red-300">{storyError}</p>
              ) : (
                <article className="whitespace-pre-line leading-relaxed">
                  {activeStory?.content ?? previewStory?.excerpt ?? ""}
                </article>
              )}
            </div>
            {previewStory && (
              <div className="flex flex-wrap gap-3 border-t border-slate-800 bg-slate-900/60 px-6 py-4 text-xs text-slate-400">
                <span>
                  {formatViews(previewStory.view_count)} {t("explore.views", "views")}
                </span>
                <span>•</span>
                <span>
                  {t("explore.updated", "Updated")} {new Date(previewStory.updated_at).toLocaleDateString()}
                </span>
                {previewStory.genre_text && (
                  <>
                    <span>•</span>
                    <span>{previewStory.genre_text}</span>
                  </>
                )}
                {previewStory.is_nsfw && (
                  <>
                    <span>•</span>
                    <span className="text-rose-300">{nsfwLabel}</span>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
      {showNsfwPrompt && pendingNsfwStory && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 px-4">
          <div className="w-full max-w-lg space-y-4 rounded-3xl border border-slate-800 bg-slate-950 p-6 text-slate-200 shadow-2xl">
            <h3 className="text-2xl font-semibold text-white">
              {t("nsfw.prompt.title", "Age-restricted story")}
            </h3>
            <p className="text-sm text-slate-300">
              {t(
                "nsfw.prompt.body",
                "\"{{title}}\" contains mature themes. Confirm that you are over 18 years old before viewing."
              ).replace("{{title}}", pendingNsfwStory.title)}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs uppercase tracking-wide text-rose-300">
              <span>{nsfwLabel}</span>
              <span>•</span>
              <span>
                {t(
                  "nsfw.prompt.warning",
                  "Explicit sexual content, nudity, or graphic violence may be present."
                )}
              </span>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={cancelNsfwPrompt}
                className="rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-300 transition hover:border-brand hover:text-white"
              >
                {t("nsfw.prompt.cancel", "Cancel")}
              </button>
              <button
                type="button"
                onClick={confirmNsfwAccess}
                className="rounded-full bg-brand px-5 py-2 text-xs font-semibold uppercase tracking-wide text-white shadow-lg shadow-brand/30 transition hover:bg-brand-light"
              >
                {t("nsfw.prompt.confirm", "I am 18 or older")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
