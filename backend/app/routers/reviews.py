from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import selectinload
from sqlmodel import Session, select

from ..database import get_session
from ..dependencies import get_current_user
from ..models import Review, Story
from ..schemas import ReviewAggregateResponse, ReviewCreate, ReviewModerationRequest, ReviewRead
from ..services.review_service import (
    add_review,
    detect_review_bombing,
    recompute_story_average,
)

router = APIRouter(prefix="/reviews", tags=["reviews"])


@router.post("/story/{story_id}", response_model=ReviewAggregateResponse, status_code=status.HTTP_201_CREATED)
def create_review(
    story_id: int,
    payload: ReviewCreate,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> ReviewAggregateResponse:
    story_stmt = (
        select(Story)
        .where(Story.id == story_id)
        .options(selectinload(Story.reviews))
    )
    story = session.exec(story_stmt).first()
    if not story:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Story not found")
    if not story.is_public and story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Story is private")

    review = add_review(
        session=session,
        story=story,
        reviewer=current_user,
        rating=payload.rating,
        comment=payload.comment,
        read_duration_seconds=payload.read_duration_seconds,
        language=payload.language,
    )

    session.refresh(story)
    story = session.exec(story_stmt).first()
    suspicious_ids = detect_review_bombing(session, story)
    weighted_average = recompute_story_average(story)

    return ReviewAggregateResponse(
        review=review,
        suspicious_review_ids=suspicious_ids,
        weighted_average=weighted_average,
    )


@router.post("/{review_id}/report", response_model=ReviewRead)
def report_review(
    review_id: int,
    payload: ReviewModerationRequest,
    session: Session = Depends(get_session),
    current_user=Depends(get_current_user),
) -> Review:
    review = session.get(Review, review_id)
    if not review:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Review not found")
    story = session.get(Story, review.story_id)
    if not story or story.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Only the author can moderate reviews")
    review.is_flagged = payload.is_flagged
    session.add(review)
    session.commit()
    session.refresh(review)
    return review
