export interface PromptComponent {
  id: number;
  language: string;
  component_type: "genre" | "central_plot" | "setting";
  component_key: string;
  text: string;
}

export interface PromptResponse {
  id: number;
  language: string;
  genre_key: string;
  genre_text: string;
  central_plot_key: string;
  central_plot_text: string;
  setting_key: string;
  setting_text: string;
}

export interface StoryRead {
  id: number;
  user_id: number;
  prompt_id?: number | null;
  title: string;
  content: string;
  language: string;
  is_public: boolean;
  is_nsfw: boolean;
  nsfw_confidence: number;
  created_at: string;
  updated_at: string;
}

export interface GenreFilter {
  key: string;
  label: string;
  story_count: number;
}

export interface StoryExploreItem {
  id: number;
  title: string;
  excerpt: string;
  author_id: number;
  author_name: string;
  genre_key: string | null;
  genre_text: string | null;
  language: string;
  created_at: string;
  updated_at: string;
  is_nsfw: boolean;
  overall_score?: number | null;
  readability_score?: number | null;
  style_score?: number | null;
  grammar_score?: number | null;
  prompt_adherence_score?: number | null;
  subjective_score?: number | null;
  view_count: number;
}

export interface TrendingStory extends StoryExploreItem {
  period_view_count: number;
}

export interface ExploreStoriesResponse {
  items: StoryExploreItem[];
  available_genres: GenreFilter[];
}

export interface TrendingStoriesResponse {
  day: TrendingStory[];
  week: TrendingStory[];
  month: TrendingStory[];
}

export interface EvaluationScore {
  readability: number;
  style: number;
  grammar: number;
  prompt_adherence: number;
  subjective: number;
  overall: number;
}

export interface EvaluationSuggestion {
  category: string;
  message: string;
}

export interface EvaluationResponse {
  evaluation_id: number;
  scores: EvaluationScore;
  suggestions: EvaluationSuggestion[];
}

export interface ReviewRead {
  id: number;
  story_id: number;
  reviewer_id: number;
  rating: number;
  comment: string;
  language: string;
  read_duration_seconds: number;
  weight: number;
  is_flagged: boolean;
  created_at: string;
}

export interface ReviewAggregateResponse {
  review: ReviewRead;
  suspicious_review_ids: number[];
  weighted_average: number;
}

export interface TokenResponse {
  token: string;
  user_id: number;
  display_name: string;
}

export interface UserRead {
  id: number;
  email: string;
  display_name: string;
  language: string;
  reputation: number;
  allow_nsfw: boolean;
  nsfw_confirmed_at?: string | null;
  created_at: string;
}

export interface StatsPoint {
  story_id: number;
  story_title: string;
  created_at: string;
  readability: number;
  style: number;
  grammar: number;
  subjective: number;
  overall: number;
}

export interface UserStats {
  user_id: number;
  totals: Record<string, number>;
  averages: Record<string, number>;
  story_count: number;
  trend: StatsPoint[];
  recommendations: string[];
}
