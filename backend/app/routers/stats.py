from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlmodel import Session

from ..database import get_session
from ..dependencies import get_current_user
from ..schemas import UserStats
from ..services.stats_service import build_user_stats

router = APIRouter(prefix="/stats", tags=["stats"])


@router.get("/me", response_model=UserStats)
def get_my_stats(
    session: Session = Depends(get_session), current_user=Depends(get_current_user)
) -> UserStats:
    data = build_user_stats(session, current_user.id)
    return UserStats(**data)
