from __future__ import annotations

from datetime import datetime, timedelta
from statistics import median
from typing import Iterable

from fastapi import HTTPException, status
from sqlmodel import Session, func, select

from ..models import Review, Story, User

MIN_READ_DURATION_SECONDS = 30
MAX_REVIEWS_PER_DAY = 5
SUSPICIOUS_WINDOW_MINUTES = 90


class ReviewLimitError(HTTPException):
    def __init__(self) -> None:
        super().__init__(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Daily review limit reached. Please leave feedback again tomorrow.",
        )


def _ensure_review_limit(session: Session, reviewer_id: int) -> None:
    cutoff = datetime.utcnow() - timedelta(hours=24)
    stmt = (
        select(func.count(Review.id))
        .where(Review.reviewer_id == reviewer_id, Review.created_at >= cutoff)
        .limit(1)
    )
    count = session.exec(stmt).one()
    if count >= MAX_REVIEWS_PER_DAY:
        raise ReviewLimitError()


def _calculate_weight(user: User, read_duration_seconds: int) -> float:
    reputation_component = max(0.5, min(2.0, 1 + user.reputation / 100))
    duration_component = 1.0 if read_duration_seconds >= MIN_READ_DURATION_SECONDS else 0.5
    return round(reputation_component * duration_component, 2)


def add_review(
    session: Session,
    story: Story,
    reviewer: User,
    rating: float,
    comment: str,
    read_duration_seconds: int,
    language: str,
) -> Review:
    if story.user_id == reviewer.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Authors cannot review their own stories.")

    if read_duration_seconds < MIN_READ_DURATION_SECONDS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Spend more time with the story before leaving a review.",
        )

    _ensure_review_limit(session, reviewer.id)

    weight = _calculate_weight(reviewer, read_duration_seconds)
    review = Review(
        story_id=story.id,
        reviewer_id=reviewer.id,
        rating=rating,
        comment=comment,
        language=language,
        read_duration_seconds=read_duration_seconds,
        weight=weight,
    )
    session.add(review)
    reviewer.reputation = min(100.0, reviewer.reputation + weight)
    session.add(reviewer)
    session.commit()
    session.refresh(review)
    return review


def _cluster_reviews(reviews: Iterable[Review]) -> list[list[Review]]:
    clusters: list[list[Review]] = []
    for review in sorted(reviews, key=lambda r: r.created_at):
        if not clusters:
            clusters.append([review])
            continue
        last_cluster = clusters[-1]
        if (review.created_at - last_cluster[0].created_at).total_seconds() <= SUSPICIOUS_WINDOW_MINUTES * 60:
            last_cluster.append(review)
        else:
            clusters.append([review])
    return clusters


def detect_review_bombing(session: Session, story: Story) -> list[int]:
    reviews = [review for review in story.reviews if not review.is_flagged]
    if len(reviews) < 3:
        return []

    clusters = _cluster_reviews(reviews)
    suspicious_ids: list[int] = []
    for cluster in clusters:
        if len(cluster) < 3:
            continue
        median_rating = median(r.rating for r in cluster)
        for review in cluster:
            if review.rating <= median_rating - 1.5 and len(review.comment.split()) < 5:
                review.is_flagged = True
                session.add(review)
                suspicious_ids.append(review.id)
    if suspicious_ids:
        session.commit()
    return suspicious_ids


def recompute_story_average(story: Story) -> float:
    ratings = [review.rating * review.weight for review in story.reviews if not review.is_flagged]
    weights = [review.weight for review in story.reviews if not review.is_flagged]
    if not ratings or sum(weights) == 0:
        return 0.0
    return round(sum(ratings) / sum(weights), 2)
