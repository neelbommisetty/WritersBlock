from __future__ import annotations

import json
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlmodel import Session, select

from ..database import get_session
from ..dependencies import get_current_user
from ..models import Prompt, Story, StoryEvaluation, StoryRevision, StoryView
from ..schemas import (
    EvaluationResponse,
    EvaluationScore,
    EvaluationSuggestion,
    ExploreStoriesResponse,
    StoryExploreRead,
    ReviewRead,
    StoryAutosaveRequest,
    StoryCreate,
    StoryRead,
    StoryRevisionRead,
    StoryUpdate,
    TrendingStoryRead,
    TrendingStoriesResponse,
)
from ..services.evaluation_service import evaluate_story
from ..services.explore_service import fetch_explore_payload, fetch_trending_groups

router = APIRouter(prefix="/stories", tags=["stories"])


@router.post("", response_model=StoryRead, status_code=status.HTTP_201_CREATED)
def create_story(
    payload: StoryCreate,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> Story:
    prompt: Optional[Prompt] = None
    if payload.prompt_id:
        prompt = session.get(Prompt, payload.prompt_id)
        if not prompt:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Prompt not found")

    story = Story(
        user_id=current_user.id,
        prompt_id=prompt.id if prompt else None,
        title=payload.title,
        content=payload.content,
        language=payload.language or current_user.language,
        is_public=payload.is_public,
        updated_at=datetime.utcnow(),
    )
    session.add(story)
    session.commit()
    session.refresh(story)
    revision = StoryRevision(story_id=story.id, content=story.content)
    session.add(revision)
    session.commit()
    return story


@router.get("", response_model=list[StoryRead])
def list_stories(
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
    mine: bool = Query(default=False),
    include_private: bool = Query(default=False),
) -> list[StoryRead]:
    stmt = select(Story)
    if mine:
        stmt = stmt.where(Story.user_id == current_user.id)
        if not include_private:
            stmt = stmt.where(Story.is_public == True)  # noqa: E712
    else:
        stmt = stmt.where((Story.is_public == True) | (Story.user_id == current_user.id))  # noqa: E712
    stmt = stmt.order_by(Story.updated_at.desc())
    return list(session.exec(stmt))


@router.get("/explore", response_model=ExploreStoriesResponse)
def explore_stories(
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
    genre: Optional[str] = Query(default=None),
    sort: str = Query(default="objective"),
) -> ExploreStoriesResponse:
    allowed_sorts = {"objective", "views", "recent", "view_count", "updated"}
    if sort.lower() not in allowed_sorts:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid sort option")

    items, genres = fetch_explore_payload(session, genre, sort)
    return ExploreStoriesResponse(
        items=[StoryExploreRead(**item) for item in items],
        available_genres=genres,
    )


@router.get("/trending", response_model=TrendingStoriesResponse)
def trending_stories(
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
    limit: int = Query(default=5, ge=1, le=20),
) -> TrendingStoriesResponse:
    groups = fetch_trending_groups(session, limit=limit)
    return TrendingStoriesResponse(
        day=[TrendingStoryRead(**item) for item in groups.get("day", [])],
        week=[TrendingStoryRead(**item) for item in groups.get("week", [])],
        month=[TrendingStoryRead(**item) for item in groups.get("month", [])],
    )


@router.post("/{story_id}/view", status_code=status.HTTP_204_NO_CONTENT)
def register_story_view(
    story_id: int,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> None:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if not story.is_public and story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Story is private")

    view = StoryView(story_id=story.id)
    session.add(view)
    session.commit()


@router.get("/{story_id}", response_model=StoryRead)
def get_story(
    story_id: int,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> Story:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if not story.is_public and story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Story is private")
    return story


@router.patch("/{story_id}", response_model=StoryRead)
def update_story(
    story_id: int,
    payload: StoryUpdate,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> Story:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot edit another user's story")

    if payload.title is not None:
        story.title = payload.title
    if payload.content is not None:
        story.content = payload.content
    if payload.is_public is not None:
        story.is_public = payload.is_public
    story.updated_at = datetime.utcnow()
    session.add(story)
    session.commit()
    session.refresh(story)
    return story


@router.post("/{story_id}/autosave", response_model=StoryRevisionRead)
def autosave_story(
    story_id: int,
    payload: StoryAutosaveRequest,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> StoryRevision:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot autosave another user's story")

    story.content = payload.content
    story.updated_at = datetime.utcnow()
    revision = StoryRevision(story_id=story.id, content=payload.content)
    session.add(story)
    session.add(revision)
    session.commit()
    session.refresh(revision)
    return revision


@router.get("/{story_id}/revisions", response_model=list[StoryRevisionRead])
def get_revisions(
    story_id: int,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> list[StoryRevision]:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot view revisions for another user's story")
    stmt = select(StoryRevision).where(StoryRevision.story_id == story_id).order_by(StoryRevision.created_at.desc())
    return list(session.exec(stmt))


@router.post("/{story_id}/evaluate", response_model=EvaluationResponse)
def evaluate_story_endpoint(
    story_id: int,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> EvaluationResponse:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot evaluate another user's story")

    prompt = session.get(Prompt, story.prompt_id) if story.prompt_id else None
    result = evaluate_story(story, prompt)
    evaluation = StoryEvaluation(
        story_id=story.id,
        readability_score=result.readability,
        style_score=result.style,
        grammar_score=result.grammar,
        prompt_adherence_score=result.prompt_adherence,
        subjective_score=result.subjective,
        overall_score=result.overall,
        suggestions=json.dumps(result.suggestions),
        language=story.language,
    )
    session.add(evaluation)
    session.commit()
    session.refresh(evaluation)

    return EvaluationResponse(
        evaluation_id=evaluation.id,
        scores=EvaluationScore(
            readability=evaluation.readability_score,
            style=evaluation.style_score,
            grammar=evaluation.grammar_score,
            prompt_adherence=evaluation.prompt_adherence_score,
            subjective=evaluation.subjective_score,
            overall=evaluation.overall_score,
        ),
        suggestions=[
            EvaluationSuggestion(category=item["category"], message=item["message"])
            for item in result.suggestions
        ],
    )


@router.get("/{story_id}/reviews", response_model=list[ReviewRead])
def get_story_reviews(
    story_id: int,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> list[ReviewRead]:
    story = session.get(Story, story_id)
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if not story.is_public and story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Story is private")
    return story.reviews
