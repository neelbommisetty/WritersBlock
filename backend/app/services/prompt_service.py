from __future__ import annotations

import random
from typing import Iterable, Optional

from fastapi import HTTPException, status
from sqlmodel import Session, select

from ..models import Prompt, PromptComponent, PromptComponentType


def _get_components(
    session: Session, language: str, component_type: PromptComponentType
) -> list[PromptComponent]:
    stmt = select(PromptComponent).where(
        PromptComponent.language == language,
        PromptComponent.component_type == component_type,
    )
    components = list(session.exec(stmt))
    if components:
        return components

    # Fallback to English if the requested language lacks data
    if language != "en":
        stmt = select(PromptComponent).where(
            PromptComponent.language == "en",
            PromptComponent.component_type == component_type,
        )
        components = list(session.exec(stmt))
    return components


def list_component_options(
    session: Session, language: str, component_type: PromptComponentType
) -> list[PromptComponent]:
    components = _get_components(session, language, component_type)
    if not components:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No {component_type.value} components available for language {language}",
        )
    return components


def _choose_component(
    components: Iterable[PromptComponent], component_key: Optional[str]
) -> PromptComponent:
    component_list = list(components)
    if component_key:
        for component in component_list:
            if component.component_key == component_key:
                return component
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Component {component_key} not found",
        )
    return random.choice(component_list)


def generate_prompt(
    session: Session,
    language: str,
    genre_key: Optional[str] = None,
    central_plot_key: Optional[str] = None,
    setting_key: Optional[str] = None,
) -> Prompt:
    genres = list_component_options(session, language, PromptComponentType.GENRE)
    plots = list_component_options(session, language, PromptComponentType.CENTRAL_PLOT)
    settings = list_component_options(session, language, PromptComponentType.SETTING)

    genre_component = _choose_component(genres, genre_key)
    plot_component = _choose_component(plots, central_plot_key)
    setting_component = _choose_component(settings, setting_key)

    prompt = Prompt(
        language=genre_component.language,
        genre_key=genre_component.component_key,
        genre_text=genre_component.text,
        central_plot_key=plot_component.component_key,
        central_plot_text=plot_component.text,
        setting_key=setting_component.component_key,
        setting_text=setting_component.text,
    )
    session.add(prompt)
    session.commit()
    session.refresh(prompt)
    return prompt
