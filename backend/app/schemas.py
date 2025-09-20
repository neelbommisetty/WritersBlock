from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, validator

from .models import PromptComponentType


class TokenResponse(BaseModel):
    token: str
    user_id: int
    display_name: str


class UserCreate(BaseModel):
    email: str
    password: str = Field(min_length=8)
    display_name: str
    language: str = Field(default="en", min_length=2, max_length=8)


class UserLogin(BaseModel):
    email: str
    password: str


class SupabaseTokenExchange(BaseModel):
    access_token: str
    language: Optional[str] = Field(default=None, min_length=2, max_length=8)


class UserRead(BaseModel):
    id: int
    email: str
    display_name: str
    language: str
    reputation: float
     allow_nsfw: bool
     nsfw_confirmed_at: Optional[datetime]
    created_at: datetime

    class Config:
        orm_mode = True


class UserSettingsUpdate(BaseModel):
    allow_nsfw: Optional[bool]


class PromptComponentRequest(BaseModel):
    language: str = Field(default="en")
    component_type: PromptComponentType


class PromptGenerateRequest(BaseModel):
    language: str = Field(default="en", min_length=2, max_length=8)
    genre_key: Optional[str]
    central_plot_key: Optional[str]
    setting_key: Optional[str]
    use_ai: bool = Field(default=False)
    user_id: Optional[int] = Field(default=None, ge=1)


class PromptResponse(BaseModel):
    id: int
    language: str
    genre_key: str
    genre_text: str
    central_plot_key: str
    central_plot_text: str
    setting_key: str
    setting_text: str

    class Config:
        orm_mode = True


class PromptComponentRead(BaseModel):
    id: int
    language: str
    component_type: PromptComponentType
    component_key: str
    text: str

    class Config:
        orm_mode = True


class StoryCreate(BaseModel):
    prompt_id: Optional[int]
    title: str
    content: str
    language: str = Field(default="en")
    is_public: bool = False


class StoryUpdate(BaseModel):
    title: Optional[str]
    content: Optional[str]
    is_public: Optional[bool]

    @validator("title", "content", pre=True, always=True)
    def not_empty(cls, value: Optional[str]) -> Optional[str]:
        if value is not None and value.strip() == "":
            raise ValueError("Value cannot be empty string")
        return value


class StoryAutosaveRequest(BaseModel):
    content: str


class StoryRead(BaseModel):
    id: int
    user_id: int
    prompt_id: Optional[int]
    title: str
    content: str
    language: str
    is_public: bool
    is_nsfw: bool
    nsfw_confidence: float
    created_at: datetime
    updated_at: datetime

    class Config:
        orm_mode = True


class StoryRevisionRead(BaseModel):
    id: int
    content: str
    created_at: datetime

    class Config:
        orm_mode = True


class GenreFilter(BaseModel):
    key: str
    label: str
    story_count: int


class StoryExploreRead(BaseModel):
    id: int
    title: str
    excerpt: str
    author_id: int
    author_name: str
    genre_key: Optional[str]
    genre_text: Optional[str]
    language: str
    created_at: datetime
    updated_at: datetime
    is_nsfw: bool
    overall_score: Optional[float]
    readability_score: Optional[float]
    style_score: Optional[float]
    grammar_score: Optional[float]
    prompt_adherence_score: Optional[float]
    subjective_score: Optional[float]
    view_count: int


class TrendingStoryRead(StoryExploreRead):
    period_view_count: int


class ExploreStoriesResponse(BaseModel):
    items: list[StoryExploreRead]
    available_genres: list[GenreFilter]


class TrendingStoriesResponse(BaseModel):
    day: list[TrendingStoryRead]
    week: list[TrendingStoryRead]
    month: list[TrendingStoryRead]


class EvaluationScore(BaseModel):
    readability: float
    style: float
    grammar: float
    prompt_adherence: float
    subjective: float
    overall: float


class EvaluationSuggestion(BaseModel):
    category: str
    message: str


class EvaluationResponse(BaseModel):
    evaluation_id: int
    scores: EvaluationScore
    suggestions: list[EvaluationSuggestion]


class ReviewCreate(BaseModel):
    rating: float = Field(ge=0, le=5)
    comment: str
    read_duration_seconds: int = Field(default=0, ge=0)
    language: str = Field(default="en")


class ReviewRead(BaseModel):
    id: int
    story_id: int
    reviewer_id: int
    rating: float
    comment: str
    language: str
    read_duration_seconds: int
    weight: float
    is_flagged: bool
    created_at: datetime

    class Config:
        orm_mode = True




class ReviewAggregateResponse(BaseModel):
    review: ReviewRead
    suspicious_review_ids: list[int]
    weighted_average: float

class StatsPoint(BaseModel):
    story_id: int
    story_title: str
    created_at: datetime
    readability: float
    style: float
    grammar: float
    subjective: float
    overall: float


class UserStats(BaseModel):
    user_id: int
    totals: dict[str, float]
    averages: dict[str, float]
    story_count: int
    trend: list[StatsPoint]
    recommendations: list[str]


class ReviewModerationRequest(BaseModel):
    is_flagged: bool
