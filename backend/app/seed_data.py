from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable

from sqlmodel import Session, select

from .config import get_settings
from .models import PromptComponent, PromptComponentType


def _read_prompt_files(path: Path) -> Iterable[dict]:
    for file_path in path.glob("*.json"):
        with file_path.open("r", encoding="utf-8") as file:
            yield json.load(file)


def seed_prompt_components(session: Session) -> None:
    has_components = session.exec(select(PromptComponent).limit(1)).first() is not None
    if has_components:
        return

    settings = get_settings()
    prompt_dir = Path(settings.prompt_data_path)
    if not prompt_dir.exists():
        return

    for data in _read_prompt_files(prompt_dir):
        language = data.get("language", "en")
        for key, text in data.get("genres", {}).items():
            session.add(
                PromptComponent(
                    language=language,
                    component_type=PromptComponentType.GENRE,
                    component_key=key,
                    text=text,
                )
            )
        for key, text in data.get("central_plots", {}).items():
            session.add(
                PromptComponent(
                    language=language,
                    component_type=PromptComponentType.CENTRAL_PLOT,
                    component_key=key,
                    text=text,
                )
            )
        for key, text in data.get("settings", {}).items():
            session.add(
                PromptComponent(
                    language=language,
                    component_type=PromptComponentType.SETTING,
                    component_key=key,
                    text=text,
                )
            )
    session.commit()
