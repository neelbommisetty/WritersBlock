"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import clsx from "clsx";
import Markdown from "react-markdown";
import {
  autosaveStory,
  createStory,
  evaluateStory,
  fetchPromptComponents,
  fetchReviews,
  fetchStats,
  generatePrompt,
  listStories,
  reportReview,
  submitReview,
  updateStory
} from "@/lib/api";
import type {
  EvaluationResponse,
  PromptComponent,
  PromptResponse,
  ReviewRead,
  StoryRead,
  UserStats
} from "@/lib/types";
import { useWritersBlock } from "@/components/providers/writersblock-provider";
import { useTranslations } from "@/components/providers/translation-provider";
import ProgressChart from "@/components/stats/progress-chart";

const COMPONENT_TYPES: PromptComponent["component_type"][] = [
  "genre",
  "central_plot",
  "setting"
];

type PromptOptions = Record<PromptComponent["component_type"], PromptComponent[]>;

type SelectedComponents = Record<PromptComponent["component_type"], string | null>;

type ReviewFormState = {
  storyId: string;
  rating: string;
  comment: string;
  readDuration: string;
};

const defaultPromptOptions: PromptOptions = {
  genre: [],
  central_plot: [],
  setting: []
};

const defaultSelected: SelectedComponents = {
  genre: null,
  central_plot: null,
  setting: null
};

const initialReviewForm: ReviewFormState = {
  storyId: "",
  rating: "",
  comment: "",
  readDuration: ""
};

export default function DashboardContent() {
  const { token, user, loading: authLoading, error: authError } = useWritersBlock();
  const t = useTranslations();

  const [promptLanguage, setPromptLanguage] = useState<string>("en");
  const [promptOptions, setPromptOptions] = useState<PromptOptions>(defaultPromptOptions);
  const [selectedComponents, setSelectedComponents] = useState<SelectedComponents>(defaultSelected);
  const [currentPrompt, setCurrentPrompt] = useState<PromptResponse | null>(null);
  const [stories, setStories] = useState<StoryRead[]>([]);
  const [currentStory, setCurrentStory] = useState<StoryRead | null>(null);
  const [storyTitle, setStoryTitle] = useState<string>("");
  const [storyContent, setStoryContent] = useState<string>("");
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [evaluation, setEvaluation] = useState<EvaluationResponse | null>(null);
  const [reviews, setReviews] = useState<ReviewRead[]>([]);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [autosaveStatus, setAutosaveStatus] = useState<string>("—");
  const [initialised, setInitialised] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [isEvaluating, setIsEvaluating] = useState<boolean>(false);
  const [isRefreshingStats, setIsRefreshingStats] = useState<boolean>(false);
  const [reviewForm, setReviewForm] = useState<ReviewFormState>(initialReviewForm);

  const autosaveTimer = useRef<NodeJS.Timeout | null>(null);
  const lastSavedContent = useRef<string>("");

  useEffect(() => {
    if (user?.language) {
      setPromptLanguage(user.language);
    }
  }, [user?.language]);

  const ensureToken = useCallback(() => {
    if (!token) {
      setErrorMessage(t("errors.authRequired", "Please sign in to continue."));
      throw new Error("Missing authentication token");
    }
    return token;
  }, [token, t]);

  const loadPromptOptions = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      const responses = await Promise.all(
        COMPONENT_TYPES.map((component) => fetchPromptComponents(token, promptLanguage, component))
      );
      const options = COMPONENT_TYPES.reduce<PromptOptions>((accumulator, component, index) => {
        accumulator[component] = responses[index];
        return accumulator;
      }, { ...defaultPromptOptions });
      setPromptOptions(options);
    } catch (error) {
      console.error("Failed to load prompt options", error);
      setErrorMessage(t("errors.general", "Something went wrong."));
    }
  }, [token, promptLanguage, t]);

  const loadStories = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      const data = await listStories(token);
      setStories(data);
    } catch (error) {
      console.error("Failed to load stories", error);
      setErrorMessage(t("errors.general", "Something went wrong."));
    }
  }, [token, t]);

  const loadStats = useCallback(async () => {
    if (!token) {
      return;
    }
    try {
      const data = await fetchStats(token);
      setStats(data);
    } catch (error) {
      console.error("Failed to load stats", error);
      setErrorMessage(t("errors.general", "Something went wrong."));
    }
  }, [token, t]);

  const loadReviewsForStory = useCallback(
    async (storyId: number) => {
      if (!token) {
        return;
      }
      try {
        const data = await fetchReviews(token, storyId);
        setReviews(data);
      } catch (error) {
        console.error("Failed to load reviews", error);
        setErrorMessage(t("errors.general", "Something went wrong."));
      }
    },
    [token, t]
  );

  useEffect(() => {
    if (!token) {
      return;
    }
    let cancelled = false;
    const initialise = async () => {
      try {
        await Promise.all([loadPromptOptions(), loadStories(), loadStats()]);
      } finally {
        if (!cancelled) {
          setInitialised(true);
        }
      }
    };
    void initialise();
    return () => {
      cancelled = true;
    };
  }, [token, loadPromptOptions, loadStories, loadStats]);

  useEffect(() => {
    setSelectedComponents((previous) => {
      const next: SelectedComponents = { ...previous };
      COMPONENT_TYPES.forEach((type) => {
        const exists = promptOptions[type].some((item) => item.component_key === previous[type]);
        if (!exists) {
          next[type] = promptOptions[type][0]?.component_key ?? null;
        }
      });
      return next;
    });
  }, [promptOptions]);

  useEffect(() => {
    if (!token || !currentStory?.id) {
      return;
    }
    if (storyContent === lastSavedContent.current) {
      return;
    }
    if (autosaveTimer.current) {
      clearTimeout(autosaveTimer.current);
    }
    setAutosaveStatus(t("dashboard.autosavePending", "pending"));
    autosaveTimer.current = setTimeout(async () => {
      try {
        const result = await autosaveStory(ensureToken(), currentStory.id, storyContent);
        lastSavedContent.current = storyContent;
        setAutosaveStatus(
          `${t("dashboard.autosaveSaved", "saved at")} ${new Date(result.created_at).toLocaleTimeString()}`
        );
      } catch (error) {
        console.error("Autosave failed", error);
        setAutosaveStatus(t("dashboard.autosaveError", "error"));
      }
    }, 2500);
    return () => {
      if (autosaveTimer.current) {
        clearTimeout(autosaveTimer.current);
      }
    };
  }, [storyContent, currentStory?.id, ensureToken, t, token]);

  const handleRandomise = useCallback(() => {
    setSelectedComponents((previous) => {
      const next: SelectedComponents = { ...previous };
      COMPONENT_TYPES.forEach((type) => {
        const options = promptOptions[type];
        if (options.length === 0) {
          next[type] = null;
          return;
        }
        const random = options[Math.floor(Math.random() * options.length)];
        next[type] = random.component_key;
      });
      return next;
    });
  }, [promptOptions]);

  const handleGeneratePrompt = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const authToken = ensureToken();
      setIsGenerating(true);
      const payload = {
        language: promptLanguage,
        genre_key: selectedComponents.genre || undefined,
        central_plot_key: selectedComponents.central_plot || undefined,
        setting_key: selectedComponents.setting || undefined
      };
      const prompt = await generatePrompt(authToken, payload);
      setCurrentPrompt(prompt);
      setStatusMessage(`${t("dashboard.currentPrompt", "Current prompt")}: ${prompt.genre_text}`);
    } catch (error) {
      console.error("Prompt generation failed", error);
      setErrorMessage(t("errors.general", "Something went wrong."));
    } finally {
      setIsGenerating(false);
    }
  }, [ensureToken, promptLanguage, selectedComponents, t]);

  const resetWorkspace = useCallback(() => {
    setCurrentStory(null);
    setStoryTitle("");
    setStoryContent("");
    setIsPublic(false);
    setEvaluation(null);
    setReviews([]);
    setStatusMessage(null);
    setErrorMessage(null);
    setAutosaveStatus("—");
    setReviewForm(initialReviewForm);
    lastSavedContent.current = "";
  }, []);

  const applyStoryState = useCallback(
    async (story: StoryRead) => {
      setCurrentStory(story);
      setStoryTitle(story.title);
      setStoryContent(story.content);
      setIsPublic(story.is_public);
      setEvaluation(null);
      setStatusMessage(`${t("dashboard.story", "Story workspace")} · #${story.id}`);
      lastSavedContent.current = story.content;
      setAutosaveStatus(
        `${t("dashboard.autosaveSaved", "saved at")} ${new Date(story.updated_at).toLocaleTimeString()}`
      );
      setReviewForm((previous) => ({ ...previous, storyId: String(story.id) }));
      await loadReviewsForStory(story.id);
    },
    [loadReviewsForStory, t]
  );

  const handleSaveStory = useCallback(
    async (manual = true) => {
      if (!storyTitle.trim() && !storyContent.trim()) {
        return;
      }
      setErrorMessage(null);
      try {
        const authToken = ensureToken();
        setIsSaving(manual);
        const title = storyTitle.trim() || "Untitled story";
        if (!currentStory) {
          const created = await createStory(authToken, {
            prompt_id: currentPrompt?.id ?? null,
            title,
            content: storyContent,
            language: promptLanguage,
            is_public: isPublic
          });
          await applyStoryState(created);
          await loadStories();
          setStatusMessage(t("dashboard.storyCreated", "Draft created"));
        } else if (manual) {
          const updated = await updateStory(authToken, currentStory.id, {
            title,
            content: storyContent,
            is_public: isPublic
          });
          await applyStoryState(updated);
          await loadStories();
          setStatusMessage(t("dashboard.storyUpdated", "Draft updated"));
        }
        lastSavedContent.current = storyContent;
      } catch (error) {
        console.error("Save failed", error);
        setErrorMessage(t("errors.general", "Something went wrong."));
      } finally {
        if (manual) {
          setIsSaving(false);
        }
      }
    },
    [
      ensureToken,
      storyTitle,
      storyContent,
      currentStory,
      currentPrompt?.id,
      promptLanguage,
      isPublic,
      applyStoryState,
      loadStories,
      t
    ]
  );

  const handleEvaluate = useCallback(async () => {
    if (!currentStory) {
      setErrorMessage(t("dashboard.selectStory", "Select a story to edit"));
      return;
    }
    setErrorMessage(null);
    try {
      const authToken = ensureToken();
      setIsEvaluating(true);
      await handleSaveStory(true);
      const result = await evaluateStory(authToken, currentStory.id);
      setEvaluation(result);
      await loadStats();
    } catch (error) {
      console.error("Evaluation failed", error);
      setErrorMessage(t("errors.general", "Something went wrong."));
    } finally {
      setIsEvaluating(false);
    }
  }, [currentStory, ensureToken, handleSaveStory, loadStats, t]);

  const handleReviewSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (!reviewForm.rating || Number.isNaN(Number(reviewForm.rating))) {
        setErrorMessage(t("errors.general", "Something went wrong."));
        return;
      }
      setErrorMessage(null);
      try {
        const authToken = ensureToken();
        const storyId = reviewForm.storyId
          ? Number(reviewForm.storyId)
          : currentStory?.id ?? null;
        if (!storyId) {
          setErrorMessage(t("dashboard.selectStory", "Select a story to edit"));
          return;
        }
        const payload = {
          rating: Number(reviewForm.rating),
          comment: reviewForm.comment,
          read_duration_seconds: Number(reviewForm.readDuration || 0),
          language: promptLanguage
        };
        const response = await submitReview(authToken, storyId, payload);
        setStatusMessage(
          `${t("dashboard.reviewSaved", "Review saved")} · ${t("dashboard.feedbackWeight", "Weight")}: ${response.weighted_average}`
        );
        setReviewForm(initialReviewForm);
        await loadReviewsForStory(storyId);
      } catch (error) {
        console.error("Review submission failed", error);
        setErrorMessage(t("errors.general", "Something went wrong."));
      }
    },
    [ensureToken, reviewForm, currentStory?.id, promptLanguage, loadReviewsForStory, t]
  );

  const handleFlagReview = useCallback(
    async (reviewId: number) => {
      try {
        const authToken = ensureToken();
        await reportReview(authToken, reviewId, true);
        if (currentStory) {
          await loadReviewsForStory(currentStory.id);
        }
      } catch (error) {
        console.error("Failed to flag review", error);
        setErrorMessage(t("errors.general", "Something went wrong."));
      }
    },
    [ensureToken, currentStory, loadReviewsForStory, t]
  );

  const handleRefreshStats = useCallback(async () => {
    setErrorMessage(null);
    try {
      const authToken = ensureToken();
      setIsRefreshingStats(true);
      await fetchStats(authToken).then(setStats);
    } catch (error) {
      console.error("Failed to refresh stats", error);
      setErrorMessage(t("errors.general", "Something went wrong."));
    } finally {
      setIsRefreshingStats(false);
    }
  }, [ensureToken, t]);

  const promptSummary = useMemo(() => {
    if (!currentPrompt) {
      return null;
    }
    return `${currentPrompt.genre_text} · ${currentPrompt.central_plot_text} · ${currentPrompt.setting_text}`;
  }, [currentPrompt]);

  if (authLoading || !initialised) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/60">
        <p className="text-sm text-slate-300">{t("dashboard.loading", "Loading your workspace...")}</p>
      </div>
    );
  }

  if (authError) {
    return (
      <div className="rounded-3xl border border-red-500/40 bg-red-900/20 p-6 text-sm text-red-200">
        {authError}
      </div>
    );
  }

  if (!token) {
    return (
      <div className="rounded-3xl border border-yellow-500/40 bg-yellow-900/20 p-6 text-sm text-yellow-100">
        {t("errors.authRequired", "Please sign in to continue.")}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {(statusMessage || errorMessage) && (
        <div
          className={clsx(
            "rounded-2xl border px-4 py-3 text-sm",
            errorMessage
              ? "border-red-500/40 bg-red-900/20 text-red-100"
              : "border-emerald-500/40 bg-emerald-900/20 text-emerald-100"
          )}
        >
          {errorMessage ?? statusMessage}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[2fr,1fr]">
        <section className="space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold text-white">{t("dashboard.promptBuilder", "Prompt builder")}</h2>
                <p className="text-sm text-slate-400">
                  {currentPrompt ? promptSummary : t("dashboard.currentPrompt", "Current prompt")}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={handleRandomise}
                  className="rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:border-brand hover:text-white"
                >
                  {t("dashboard.randomise", "Randomise")}
                </button>
                <button
                  onClick={handleGeneratePrompt}
                  disabled={isGenerating}
                  className="rounded-full bg-brand px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-brand-dark disabled:opacity-60"
                >
                  {isGenerating ? "..." : t("dashboard.generate", "Generate prompt")}
                </button>
              </div>
            </div>
            <div className="mt-6 grid gap-4 md:grid-cols-3">
              <label className="flex flex-col gap-2 text-sm">
                <span className="text-slate-300">{t("dashboard.promptLanguage", "Prompt language")}</span>
                <select
                  value={promptLanguage}
                  onChange={(event) => setPromptLanguage(event.target.value)}
                  className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                >
                  <option value="en">English</option>
                </select>
              </label>
              {COMPONENT_TYPES.map((type) => (
                <label key={type} className="flex flex-col gap-2 text-sm">
                  <span className="text-slate-300">
                    {t(
                      type === "genre"
                        ? "dashboard.genre"
                        : type === "central_plot"
                        ? "dashboard.centralPlot"
                        : "dashboard.setting",
                      type
                    )}
                  </span>
                  <select
                    value={selectedComponents[type] ?? ""}
                    onChange={(event) =>
                      setSelectedComponents((prev) => ({ ...prev, [type]: event.target.value || null }))
                    }
                    className="rounded-2xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Random</option>
                    {promptOptions[type].map((option) => (
                      <option key={option.id} value={option.component_key}>
                        {option.text}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
            {currentPrompt && (
              <div className="mt-4 rounded-2xl border border-slate-700 bg-slate-950/60 p-4 text-sm text-slate-200">
                {promptSummary}
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <h2 className="text-xl font-semibold text-white">{t("dashboard.story", "Story workspace")}</h2>
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span>{t("dashboard.autosave", "Autosave")}:</span>
                <span className="font-mono text-slate-200">{autosaveStatus}</span>
              </div>
            </div>
            <div className="mt-4 grid gap-4 lg:grid-cols-[2fr,1fr]">
              <div className="space-y-4">
                <input
                  value={storyTitle}
                  onChange={(event) => setStoryTitle(event.target.value)}
                  placeholder={t("dashboard.title", "Story title")}
                  className="w-full rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-brand"
                />
                <textarea
                  value={storyContent}
                  onChange={(event) => setStoryContent(event.target.value)}
                  placeholder={t("dashboard.content", "Story content")}
                  rows={16}
                  className="w-full resize-y rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-brand"
                />
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <label className="inline-flex items-center gap-2 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(event) => setIsPublic(event.target.checked)}
                      className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-brand focus:ring-brand"
                    />
                    {t("dashboard.public", "Public")}
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={resetWorkspace}
                      className="rounded-full border border-slate-700 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-200 transition hover:border-brand hover:text-white"
                    >
                      {t("dashboard.newStory", "New draft")}
                    </button>
                    <button
                      onClick={() => void handleSaveStory(true)}
                      disabled={isSaving}
                      className="rounded-full bg-brand px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-brand-dark disabled:opacity-60"
                    >
                      {isSaving ? "..." : t("dashboard.saveDraft", "Save draft")}
                    </button>
                    <button
                      onClick={() => void handleEvaluate()}
                      disabled={isEvaluating}
                      className="rounded-full border border-brand px-4 py-2 text-xs font-semibold uppercase tracking-wide text-brand transition hover:bg-brand/20 disabled:opacity-60"
                    >
                      {isEvaluating ? "..." : t("dashboard.evaluate", "Evaluate story")}
                    </button>
                  </div>
                </div>
              </div>
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
                  <h3 className="text-sm font-semibold text-slate-200">Preview</h3>
                  <div className="mt-3 h-[24rem] overflow-y-auto rounded-xl bg-slate-950/60 p-4 text-sm text-slate-300">
                    {storyContent ? <Markdown>{storyContent}</Markdown> : <p className="text-slate-500">...</p>}
                  </div>
                </div>
                {evaluation && (
                  <div className="rounded-2xl border border-emerald-500/20 bg-emerald-900/10 p-4">
                    <h3 className="text-sm font-semibold text-emerald-200">
                      {t("dashboard.evaluations", "Evaluation summary")}
                    </h3>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-emerald-100">
                      {Object.entries(evaluation.scores).map(([key, value]) => (
                        <div
                          key={key}
                          className="rounded-xl border border-emerald-500/30 bg-emerald-900/20 px-3 py-2"
                        >
                          <p className="text-[0.7rem] uppercase tracking-wide text-emerald-300">{key}</p>
                          <p className="text-lg font-semibold">{value.toFixed(2)}</p>
                        </div>
                      ))}
                    </div>
                    <ul className="mt-3 space-y-2 text-xs text-emerald-100">
                      {evaluation.suggestions.map((suggestion, index) => (
                        <li key={index} className="rounded-xl border border-emerald-500/20 bg-emerald-900/20 px-3 py-2">
                          <span className="font-semibold uppercase tracking-wide">{suggestion.category}</span>
                          <p className="mt-1 text-emerald-50">{suggestion.message}</p>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="space-y-6">
          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">{t("dashboard.stats", "Progress analytics")}</h2>
              <button
                onClick={() => void handleRefreshStats()}
                disabled={isRefreshingStats}
                className="rounded-full border border-slate-700 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-slate-200 transition hover:border-brand hover:text-white disabled:opacity-50"
              >
                {t("dashboard.refresh", "Refresh")}
              </button>
            </div>
            {stats && stats.story_count > 0 ? (
              <div className="mt-4 space-y-4 text-sm text-slate-300">
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {Object.entries(stats.averages).map(([key, value]) => (
                    <div key={key} className="rounded-xl border border-slate-700 bg-slate-950/60 px-3 py-2">
                      <p className="text-[0.7rem] uppercase tracking-wide text-slate-400">{key}</p>
                      <p className="text-lg font-semibold text-white">{value.toFixed(2)}</p>
                    </div>
                  ))}
                </div>
                <ProgressChart points={stats.trend} />
                <div>
                  <h3 className="text-sm font-semibold text-white">
                    {t("dashboard.recommendations", "Recommendations")}
                  </h3>
                  <ul className="mt-2 space-y-1 text-xs text-slate-300">
                    {stats.recommendations.map((item, index) => (
                      <li key={index} className="rounded-xl border border-slate-700 bg-slate-950/50 px-3 py-2">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-400">{t("dashboard.statsEmpty", "No evaluations yet")}</p>
            )}
          </div>

          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">{t("dashboard.myStories", "My stories")}</h2>
              <span className="text-xs text-slate-400">{stories.length}</span>
            </div>
            <ul className="mt-4 space-y-3">
              {stories.map((story) => (
                <li key={story.id} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3 text-sm">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-white">{story.title || "Untitled"}</p>
                      <p className="text-xs text-slate-400">
                        {new Date(story.updated_at).toLocaleString()} · {story.is_public ? "Public" : "Private"}
                      </p>
                    </div>
                    <button
                      onClick={() => void applyStoryState(story)}
                      className="rounded-full border border-slate-700 px-3 py-1 text-[0.65rem] font-semibold uppercase tracking-wide text-slate-200 transition hover:border-brand hover:text-white"
                    >
                      {t("dashboard.view", "View")}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl border border-slate-800 bg-slate-900/60 p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-white">{t("dashboard.reviews", "Peer reviews")}</h2>
            <form className="mt-4 space-y-3 text-sm" onSubmit={(event) => void handleReviewSubmit(event)}>
              <label className="flex flex-col gap-1">
                <span className="text-slate-300">{t("dashboard.reviewStory", "Story ID")}</span>
                <input
                  value={reviewForm.storyId}
                  onChange={(event) => setReviewForm((prev) => ({ ...prev, storyId: event.target.value }))}
                  placeholder={currentStory ? String(currentStory.id) : ""}
                  className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-300">{t("dashboard.reviewRating", "Rating (0-5)")}</span>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step={0.5}
                    value={reviewForm.rating}
                    onChange={(event) => setReviewForm((prev) => ({ ...prev, rating: event.target.value }))}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                    required
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-slate-300">{t("dashboard.reviewDuration", "Read duration (seconds)")}</span>
                  <input
                    type="number"
                    min={0}
                    value={reviewForm.readDuration}
                    onChange={(event) => setReviewForm((prev) => ({ ...prev, readDuration: event.target.value }))}
                    className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="text-slate-300">{t("dashboard.reviewComment", "Comment")}</span>
                <textarea
                  value={reviewForm.comment}
                  onChange={(event) => setReviewForm((prev) => ({ ...prev, comment: event.target.value }))}
                  className="min-h-[6rem] rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </label>
              <button
                type="submit"
                className="w-full rounded-full bg-brand px-4 py-2 text-xs font-semibold uppercase tracking-wide text-white transition hover:bg-brand-dark"
              >
                {t("dashboard.submitReview", "Submit review")}
              </button>
            </form>
            <div className="mt-5 space-y-3">
              {reviews.length === 0 ? (
                <p className="text-xs text-slate-400">{t("dashboard.noReviews", "No reviews yet.")}</p>
              ) : (
                reviews.map((review) => {
                  const canFlag = currentStory && review.story_id === currentStory.id && currentStory.user_id === user?.id;
                  return (
                    <div key={review.id} className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-200">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-white">{review.rating.toFixed(1)}★</span>
                        <span className="text-[0.6rem] uppercase tracking-wide text-slate-400">
                          {t("dashboard.feedbackWeight", "Weight")}: {review.weight}
                        </span>
                      </div>
                      <p className="mt-2 text-slate-300">{review.comment}</p>
                      <p className="mt-1 text-[0.65rem] text-slate-500">
                        {t("dashboard.readDuration", "Read time")}: {review.read_duration_seconds}s
                      </p>
                      {canFlag && !review.is_flagged && (
                        <button
                          onClick={() => void handleFlagReview(review.id)}
                          className="mt-2 rounded-full border border-red-400/40 px-3 py-1 text-[0.6rem] font-semibold uppercase tracking-wide text-red-200 transition hover:border-red-300 hover:text-red-100"
                        >
                          {t("dashboard.flagReview", "Report review")}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
