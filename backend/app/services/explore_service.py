from __future__ import annotations

from datetime import datetime, timedelta
from typing import Optional, Sequence

from sqlmodel import Session, func, select

from ..models import Prompt, Story, StoryEvaluation, StoryView, User

StoryPayload = dict[str, object]


def _latest_evaluations_map(
    session: Session, story_ids: Sequence[int]
) -> dict[int, StoryEvaluation]:
    if not story_ids:
        return {}

    stmt = (
        select(StoryEvaluation)
        .where(StoryEvaluation.story_id.in_(story_ids))
        .order_by(StoryEvaluation.story_id, StoryEvaluation.created_at.desc())
    )
    evaluations: dict[int, StoryEvaluation] = {}
    for evaluation in session.exec(stmt):
        if evaluation.story_id not in evaluations:
            evaluations[evaluation.story_id] = evaluation
    return evaluations


def _view_counts_map(session: Session, story_ids: Sequence[int]) -> dict[int, int]:
    if not story_ids:
        return {}

    stmt = (
        select(StoryView.story_id, func.count(StoryView.id))
        .where(StoryView.story_id.in_(story_ids))
        .group_by(StoryView.story_id)
    )
    return {story_id: count for story_id, count in session.exec(stmt).all()}


def _build_excerpt(text: str, limit: int = 280) -> str:
    compact = " ".join(text.split())
    if len(compact) <= limit:
        return compact
    truncated = compact[:limit].rsplit(" ", 1)[0].rstrip(",.;: ")
    return f"{truncated}…"


def _build_story_payload(
    story: Story,
    author: User,
    prompt: Optional[Prompt],
    evaluation: Optional[StoryEvaluation],
    total_views: int,
) -> StoryPayload:
    return {
        "id": story.id,
        "title": story.title,
        "excerpt": _build_excerpt(story.content),
        "author_id": author.id,
        "author_name": author.display_name,
        "genre_key": prompt.genre_key if prompt else None,
        "genre_text": prompt.genre_text if prompt else None,
        "created_at": story.created_at,
        "updated_at": story.updated_at,
        "language": story.language,
        "is_nsfw": story.is_nsfw,
        "overall_score": evaluation.overall_score if evaluation else None,
        "readability_score": evaluation.readability_score if evaluation else None,
        "style_score": evaluation.style_score if evaluation else None,
        "grammar_score": evaluation.grammar_score if evaluation else None,
        "prompt_adherence_score": evaluation.prompt_adherence_score if evaluation else None,
        "subjective_score": evaluation.subjective_score if evaluation else None,
        "view_count": total_views,
    }


def _sort_items(items: list[StoryPayload], sort: str) -> list[StoryPayload]:
    sort_key = sort.lower()
    if sort_key in {"views", "view_count"}:
        return sorted(
            items,
            key=lambda item: (
                item.get("view_count", 0),
                (item.get("overall_score") or 0.0),
                item.get("updated_at"),
            ),
            reverse=True,
        )
    if sort_key in {"recent", "updated"}:
        return sorted(items, key=lambda item: item.get("updated_at"), reverse=True)
    # Default to objective overall score ordering
    return sorted(
        items,
        key=lambda item: (
            (item.get("overall_score") or 0.0),
            item.get("view_count", 0),
            item.get("updated_at"),
        ),
        reverse=True,
    )


def _story_payload_map(
    session: Session, story_ids: Sequence[int], include_nsfw: bool
) -> dict[int, StoryPayload]:
    if not story_ids:
        return {}

    stmt = (
        select(Story, User, Prompt)
        .join(User, Story.user_id == User.id)
        .join(Prompt, Story.prompt_id == Prompt.id, isouter=True)
        .where(Story.id.in_(story_ids), Story.is_public == True)
    )
    if not include_nsfw:
        stmt = stmt.where(Story.is_nsfw == False)
    rows = session.exec(stmt).all()
    evaluations = _latest_evaluations_map(session, story_ids)
    views = _view_counts_map(session, story_ids)

    payload: dict[int, StoryPayload] = {}
    for story, author, prompt in rows:
        payload[story.id] = _build_story_payload(
            story,
            author,
            prompt,
            evaluations.get(story.id),
            views.get(story.id, 0),
        )
    return payload


def fetch_explore_payload(
    session: Session, genre: Optional[str], sort: str, include_nsfw: bool
) -> tuple[list[StoryPayload], list[dict[str, object]]]:
    genre_stmt = (
        select(Prompt.genre_key, Prompt.genre_text, func.count(Story.id))
        .select_from(Story)
        .join(Prompt, Story.prompt_id == Prompt.id)
        .where(Story.is_public == True)
        .group_by(Prompt.genre_key, Prompt.genre_text)
    )
    if not include_nsfw:
        genre_stmt = genre_stmt.where(Story.is_nsfw == False)
    genre_filters = [
        {
            "key": genre_key,
            "label": genre_text,
            "story_count": count,
        }
        for genre_key, genre_text, count in session.exec(genre_stmt).all()
        if genre_key
    ]

    genre_filters.sort(key=lambda entry: str(entry.get("label", "")).lower())

    stmt = (
        select(Story, User, Prompt)
        .join(User, Story.user_id == User.id)
        .join(Prompt, Story.prompt_id == Prompt.id, isouter=True)
        .where(Story.is_public == True)
    )
    if not include_nsfw:
        stmt = stmt.where(Story.is_nsfw == False)
    if genre:
        stmt = stmt.where(Prompt.genre_key == genre)

    rows = session.exec(stmt).all()
    story_ids = [story.id for story, _, _ in rows]
    evaluations = _latest_evaluations_map(session, story_ids)
    views = _view_counts_map(session, story_ids)

    items: list[StoryPayload] = [
        _build_story_payload(
            story,
            author,
            prompt,
            evaluations.get(story.id),
            views.get(story.id, 0),
        )
        for story, author, prompt in rows
    ]

    sorted_items = _sort_items(items, sort)
    return sorted_items, genre_filters


def fetch_trending_groups(
    session: Session, limit: int = 5, include_nsfw: bool = False
) -> dict[str, list[StoryPayload]]:
    periods = {
        "day": timedelta(days=1),
        "week": timedelta(days=7),
        "month": timedelta(days=30),
    }
    groups: dict[str, list[StoryPayload]] = {}

    for key, delta in periods.items():
        cutoff = datetime.utcnow() - delta
        stmt = (
            select(StoryView.story_id, func.count(StoryView.id).label("views"))
            .join(Story, StoryView.story_id == Story.id)
            .where(Story.is_public == True, StoryView.viewed_at >= cutoff)
            .group_by(StoryView.story_id)
            .order_by(func.count(StoryView.id).desc())
            .limit(limit)
        )
        if not include_nsfw:
            stmt = stmt.where(Story.is_nsfw == False)
        rows = session.exec(stmt).all()
        story_ids = [story_id for story_id, _ in rows]
        base_payload = _story_payload_map(session, story_ids, include_nsfw=include_nsfw)
        ordered: list[StoryPayload] = []
        for story_id, period_views in rows:
            payload = base_payload.get(story_id)
            if not payload:
                continue
            enriched = dict(payload)
            enriched["period_view_count"] = period_views
            ordered.append(enriched)
        groups[key] = ordered

    return groups
