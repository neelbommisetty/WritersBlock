from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlmodel import Session

from ..database import get_session
from ..models import PromptComponentType
from ..schemas import (
    PromptComponentRead,
    PromptGenerateRequest,
    PromptResponse,
)
from ..services.prompt_service import generate_prompt, list_component_options

router = APIRouter(prefix="/prompts", tags=["prompts"])


@router.get("/components/{component_type}", response_model=list[PromptComponentRead])
def list_components(
    component_type: PromptComponentType,
    language: str = Query(default="en"),
    session: Session = Depends(get_session),
) -> list[PromptComponentRead]:
    components = list_component_options(session, language, component_type)
    return components


@router.post("/generate", response_model=PromptResponse)
def create_prompt(
    payload: PromptGenerateRequest, session: Session = Depends(get_session)
) -> PromptResponse:
    prompt = generate_prompt(
        session=session,
        language=payload.language,
        genre_key=payload.genre_key,
        central_plot_key=payload.central_plot_key,
        setting_key=payload.setting_key,
        use_ai=payload.use_ai,
        user_id=payload.user_id,
    )
    return prompt
