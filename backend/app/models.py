from __future__ import annotations

from datetime import datetime, timedelta
from enum import Enum
from typing import Optional

from sqlmodel import Field, Relationship, SQLModel


class PromptComponentType(str, Enum):
    GENRE = "genre"
    CENTRAL_PLOT = "central_plot"
    SETTING = "setting"


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    email: str = Field(index=True, unique=True)
    display_name: str
    password_hash: str
    reputation: float = Field(default=0.0)
    language: str = Field(default="en")
    external_provider: Optional[str] = Field(default=None, index=True)
    external_id: Optional[str] = Field(default=None, index=True)
    allow_nsfw: bool = Field(default=False)
    nsfw_confirmed_at: Optional[datetime] = Field(default=None)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    stories: list["Story"] = Relationship(back_populates="author")


class AuthToken(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    token: str = Field(index=True, unique=True)
    user_id: int = Field(foreign_key="user.id")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    expires_at: datetime = Field(default_factory=lambda: datetime.utcnow() + timedelta(hours=24))
    user: Optional[User] = Relationship()


class PromptComponent(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    language: str = Field(index=True)
    component_type: PromptComponentType = Field(index=True)
    component_key: str = Field(index=True)
    text: str


class Prompt(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    language: str
    genre_key: str
    genre_text: str
    central_plot_key: str
    central_plot_text: str
    setting_key: str
    setting_text: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    stories: list["Story"] = Relationship(back_populates="prompt")


class Story(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    user_id: int = Field(foreign_key="user.id", index=True)
    prompt_id: Optional[int] = Field(default=None, foreign_key="prompt.id")
    title: str
    content: str
    language: str = Field(default="en")
    is_public: bool = Field(default=False)
    is_nsfw: bool = Field(default=False, index=True)
    nsfw_confidence: float = Field(default=0.0)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)
    author: Optional[User] = Relationship(back_populates="stories")
    prompt: Optional[Prompt] = Relationship(back_populates="stories")
    revisions: list["StoryRevision"] = Relationship(back_populates="story")
    evaluations: list["StoryEvaluation"] = Relationship(back_populates="story")
    reviews: list["Review"] = Relationship(back_populates="story")
    views: list["StoryView"] = Relationship(back_populates="story")


class StoryRevision(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    story_id: int = Field(foreign_key="story.id")
    content: str
    created_at: datetime = Field(default_factory=datetime.utcnow)
    story: Optional[Story] = Relationship(back_populates="revisions")


class StoryEvaluation(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    story_id: int = Field(foreign_key="story.id")
    readability_score: float
    style_score: float
    grammar_score: float
    prompt_adherence_score: float
    subjective_score: float
    overall_score: float
    suggestions: str
    language: str = Field(default="en")
    created_at: datetime = Field(default_factory=datetime.utcnow)
    story: Optional[Story] = Relationship(back_populates="evaluations")


class Review(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    story_id: int = Field(foreign_key="story.id", index=True)
    reviewer_id: int = Field(foreign_key="user.id")
    rating: float
    comment: str
    language: str = Field(default="en")
    read_duration_seconds: int = Field(default=0)
    weight: float = Field(default=1.0)
    is_flagged: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    story: Optional[Story] = Relationship(back_populates="reviews")
    reviewer: Optional[User] = Relationship()


class StoryView(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    story_id: int = Field(foreign_key="story.id", index=True)
    viewed_at: datetime = Field(default_factory=datetime.utcnow, index=True)
    story: Optional[Story] = Relationship(back_populates="views")
