from __future__ import annotations

import logging
import random
import re
import uuid
from collections import Counter
from typing import Any, Iterable, Optional

from fastapi import HTTPException, status
from sqlmodel import Session, select

from ..models import (
    Prompt,
    PromptComponent,
    PromptComponentType,
    Review,
    Story,
    User,
)
from .ai_service import AIServiceClient, AIServiceError

logger = logging.getLogger(__name__)

_KEYWORD_STOPWORDS = {
    "the",
    "and",
    "with",
    "that",
    "into",
    "from",
    "their",
    "they",
    "this",
    "those",
    "must",
    "will",
    "have",
    "about",
    "after",
    "before",
    "across",
    "through",
    "among",
    "story",
    "stories",
    "tale",
    "voice",
    "world",
    "readers",
    "reader",
    "peers",
    "feedback",
    "destiny",
    "magic",
    "power",
}

_PROTAGONIST_TRAITS = [
    "world-weary",
    "audacious",
    "methodical",
    "restless",
    "empathetic",
    "cunning",
    "idealistic",
    "haunted",
    "imaginative",
    "tenacious",
    "soft-spoken",
    "unconventional",
]

_PROTAGONIST_ROLES = [
    "archivist",
    "cartographer",
    "diplomat",
    "engineer",
    "musician",
    "storyteller",
    "guardian",
    "investigator",
    "scholar",
    "mediator",
    "inventor",
    "astronomer",
    "oracle",
    "smuggler",
]

_MISSION_TEMPLATES = [
    "decode a lattice of {theme} signals woven through the {setting}",
    "broker peace among rival {theme} houses before violence spills across the {setting}",
    "chart an untamed passage through the {setting} to keep {theme} alive",
    "assemble a coalition inspired by {theme} legends whispered through the {setting}",
    "transform a fragile tradition of {theme} to reshape this {genre} realm",
    "steal back stories of {theme} hidden by the gatekeepers of the {setting}",
    "mentor a prodigy whose gift for {theme} could redefine the {setting}",
    "protect a mosaic of {theme} voices migrating across the {setting}",
]

_STAKE_TEMPLATES = [
    "before the next eclipse erases every trace of {theme}",
    "before a rival claims the same {theme} destiny",
    "before the {setting} seals itself away for another century",
    "before hope curdles into fear for everyone watching",
    "before the chorus of {theme} falls silent forever",
    "before a cascade of paradoxes unravels memories of {theme}",
]

_CLOSING_LINES = [
    "It leaves space for collaborative twists driven by future peer reviews.",
    "This AI-guided arc invites experimentation and evolving feedback.",
    "The outline balances discovery with personalised momentum.",
]

_GENERIC_THEMES = [
    "legacy",
    "hope",
    "memory",
    "transformation",
    "rebellion",
    "kinship",
    "imagination",
    "justice",
    "resilience",
    "mystery",
]


class AdaptivePlotGenerator:
    """Compose adaptive prompt components via an external AI with graceful fallbacks."""

    def __init__(self, session: Session, language: str) -> None:
        self.session = session
        self.language = language
        self.ai_client = AIServiceClient()

    def _extract_keywords(self, texts: Iterable[str], limit: int = 6) -> list[str]:
        counter: Counter[str] = Counter()
        for text in texts:
            if not text:
                continue
            tokens = re.findall(r"[a-zA-Z']+", text.lower())
            filtered = [token for token in tokens if len(token) > 3 and token not in _KEYWORD_STOPWORDS]
            counter.update(filtered)
        return [word for word, _ in counter.most_common(limit)]

    def _user_display_name(self, user_id: Optional[int]) -> Optional[str]:
        if not user_id:
            return None
        user = self.session.get(User, user_id)
        return user.display_name if user else None

    def _user_keywords(self, user_id: Optional[int]) -> list[str]:
        if not user_id:
            return []
        stmt = select(Story).where(Story.user_id == user_id)
        stories = self.session.exec(stmt).all()
        texts: list[str] = []
        for story in stories:
            if story.title:
                texts.append(story.title)
            if story.content:
                texts.append(story.content)
        return self._extract_keywords(texts)

    def _peer_keywords(self, user_id: Optional[int]) -> list[str]:
        if not user_id:
            return []
        stmt = (
            select(Review)
            .join(Story, Review.story_id == Story.id)
            .where(
                Story.user_id == user_id,
                Review.is_flagged == False,  # noqa: E712
                Review.rating >= 3.5,
            )
        )
        comments = [review.comment for review in self.session.exec(stmt).all() if review.comment]
        return self._extract_keywords(comments)

    @staticmethod
    def _clean_phrase(text: str) -> str:
        return text.strip().strip(".?!")

    def _setting_snapshot(self, setting_text: str) -> str:
        keywords = self._extract_keywords([setting_text], limit=3)
        if keywords:
            return " ".join(keywords)
        return self._clean_phrase(setting_text).lower()

    def _fallback_keywords(
        self, genre_component: PromptComponent, setting_component: Optional[PromptComponent]
    ) -> list[str]:
        key_texts = [
            genre_component.text,
            genre_component.component_key.replace("_", " "),
        ]
        if setting_component:
            key_texts.extend(
                [setting_component.text, setting_component.component_key.replace("_", " ")]
            )
        fallback = self._extract_keywords(key_texts)
        return fallback or list(_GENERIC_THEMES)

    def _compose_protagonist(
        self, user_keywords: list[str], display_name: Optional[str]
    ) -> str:
        trait = random.choice(_PROTAGONIST_TRAITS)
        role = random.choice(_PROTAGONIST_ROLES)
        base = f"a {trait} {role}"
        if user_keywords:
            focus = random.choice(user_keywords)
            return f"{base} fascinated by {focus}"
        if display_name:
            return f"{base} attuned to the stories {display_name} loves to tell"
        return base

    def _compose_mission(
        self,
        keyword_pool: list[str],
        genre_text: str,
        setting_text: str,
    ) -> str:
        theme = random.choice(keyword_pool or _GENERIC_THEMES)
        template = random.choice(_MISSION_TEMPLATES)
        return template.format(
            theme=theme,
            setting=self._setting_snapshot(setting_text),
            genre=self._clean_phrase(genre_text).lower(),
        )

    def _compose_stakes(self, keyword_pool: list[str], setting_text: str) -> str:
        template = random.choice(_STAKE_TEMPLATES)
        theme = random.choice(keyword_pool or _GENERIC_THEMES)
        return template.format(theme=theme, setting=self._setting_snapshot(setting_text))

    def _compose_review_line(
        self,
        review_keywords: list[str],
        user_keywords: list[str],
        display_name: Optional[str],
    ) -> str:
        if review_keywords:
            keyword = random.choice(review_keywords)
            return f"It honours recent peer feedback celebrating {keyword}."
        if user_keywords:
            keyword = random.choice(user_keywords)
            return f"It leans into {keyword}, a motif your community connects with."
        if display_name:
            return f"It is tailored to the imaginative voice {display_name} brings to each draft."
        return random.choice(_CLOSING_LINES)

    @staticmethod
    def _coerce_text(*candidates: Any) -> Optional[str]:
        for candidate in candidates:
            if isinstance(candidate, str):
                stripped = candidate.strip()
                if stripped:
                    return stripped
            elif isinstance(candidate, dict):
                for key in ("text", "summary", "description", "value"):
                    value = candidate.get(key)
                    if isinstance(value, str):
                        stripped = value.strip()
                        if stripped:
                            return stripped
            elif isinstance(candidate, list):
                joined = " ".join(
                    part.strip() for part in candidate if isinstance(part, str) and part.strip()
                ).strip()
                if joined:
                    return joined
        return None

    @staticmethod
    def _coerce_list(*candidates: Any) -> list[str]:
        collected: list[str] = []
        seen: set[str] = set()
        for candidate in candidates:
            if isinstance(candidate, list):
                values = candidate
            elif isinstance(candidate, dict):
                values = []
                for key in ("items", "values", "points", "list"):
                    nested = candidate.get(key)
                    if isinstance(nested, list):
                        values.extend(nested)
            elif isinstance(candidate, str):
                values = [candidate]
            else:
                values = []
            for value in values:
                if isinstance(value, str):
                    stripped = value.strip()
                    if stripped and stripped not in seen:
                        seen.add(stripped)
                        collected.append(stripped)
        return collected

    @staticmethod
    def _coerce_key(*candidates: Any) -> Optional[str]:
        for candidate in candidates:
            if isinstance(candidate, str):
                key = candidate.strip()
                if key:
                    return key
        return None

    def _build_central_component(
        self,
        genre_component: PromptComponent,
        ai_payload: dict[str, Any],
    ) -> Optional[PromptComponent]:
        central_text = self._coerce_text(
            ai_payload.get("central_plot"),
            ai_payload.get("centralPlot"),
            ai_payload.get("central_plot_text"),
            ai_payload.get("plot"),
            ai_payload.get("plot_summary"),
        )
        if not central_text:
            return None

        extras: list[str] = []
        synopsis = self._coerce_text(ai_payload.get("synopsis"), ai_payload.get("overview"))
        if synopsis and synopsis not in central_text:
            extras.append(synopsis)
        plot_points = self._coerce_list(
            ai_payload.get("plot_points"),
            ai_payload.get("beats"),
            ai_payload.get("key_events"),
        )
        if plot_points:
            extras.append("Key plot points: " + "; ".join(plot_points))
        tone = self._coerce_text(ai_payload.get("tone"))
        if tone:
            extras.append(f"Tone: {tone}")

        if extras:
            central_text = f"{central_text}\n\n" + "\n".join(extras)

        key = self._coerce_key(
            ai_payload.get("central_plot_key"),
            ai_payload.get("centralPlotKey"),
            ai_payload.get("plot_key"),
        ) or f"ai_{uuid.uuid4().hex[:10]}"

        return PromptComponent(
            language=genre_component.language,
            component_type=PromptComponentType.CENTRAL_PLOT,
            component_key=key,
            text=central_text.strip(),
        )

    def _build_setting_component(
        self,
        genre_component: PromptComponent,
        base_setting_component: PromptComponent,
        ai_payload: dict[str, Any],
    ) -> Optional[PromptComponent]:
        setting_text = self._coerce_text(
            ai_payload.get("setting"),
            ai_payload.get("setting_text"),
            ai_payload.get("world"),
            ai_payload.get("environment"),
            ai_payload.get("setting_summary"),
        )
        detail_candidates = [
            ai_payload.get("setting_details"),
            ai_payload.get("world_details"),
            ai_payload.get("landmarks"),
            ai_payload.get("textures"),
        ]
        details = self._coerce_list(*detail_candidates)
        atmosphere = self._coerce_text(ai_payload.get("atmosphere"), ai_payload.get("mood"))
        if atmosphere:
            details.append(f"Atmosphere: {atmosphere}")

        if details and setting_text:
            setting_text = f"{setting_text}\n\nSetting details: " + "; ".join(details)
        elif details and not setting_text:
            base_phrase = self._clean_phrase(base_setting_component.text)
            setting_text = f"{base_phrase}. Setting details: " + "; ".join(details)

        if not setting_text:
            return None

        key = self._coerce_key(
            ai_payload.get("setting_key"),
            ai_payload.get("settingKey"),
            ai_payload.get("world_key"),
        ) or f"ai_setting_{uuid.uuid4().hex[:10]}"

        return PromptComponent(
            language=genre_component.language,
            component_type=PromptComponentType.SETTING,
            component_key=key,
            text=setting_text.strip(),
        )

    def _generate_via_ai(
        self,
        genre_component: PromptComponent,
        setting_component: PromptComponent,
        plot_hint: Optional[PromptComponent],
        display_name: Optional[str],
        user_keywords: list[str],
        peer_keywords: list[str],
        keyword_pool: list[str],
        user_id: Optional[int],
    ) -> tuple[Optional[PromptComponent], Optional[PromptComponent]]:
        user_profile: dict[str, Any] = {"themes": user_keywords}
        if user_id is not None:
            user_profile["id"] = user_id
        if display_name:
            user_profile["display_name"] = display_name

        ai_payload = self.ai_client.generate_prompt_ideas(
            language=self.language,
            genre=genre_component.text,
            setting_hint=setting_component.text if setting_component else None,
            user_profile=user_profile,
            peer_themes=peer_keywords,
            keyword_pool=keyword_pool,
            central_plot_hint=plot_hint.text if plot_hint else None,
        )

        plot_component = self._build_central_component(genre_component, ai_payload)
        setting_component_ai = self._build_setting_component(
            genre_component, setting_component, ai_payload
        )
        return plot_component, setting_component_ai

    def _fallback_plot_component(
        self,
        genre_component: PromptComponent,
        setting_component: PromptComponent,
        display_name: Optional[str],
        user_keywords: list[str],
        peer_keywords: list[str],
        keyword_pool: list[str],
        plot_hint: Optional[PromptComponent],
    ) -> PromptComponent:
        if plot_hint is not None:
            return plot_hint

        protagonist = self._compose_protagonist(user_keywords, display_name)
        mission = self._compose_mission(keyword_pool, genre_component.text, setting_component.text)
        stakes = self._compose_stakes(keyword_pool, setting_component.text)
        review_line = self._compose_review_line(peer_keywords, user_keywords, display_name)

        genre_phrase = self._clean_phrase(genre_component.text).lower()
        setting_phrase = self._clean_phrase(setting_component.text).lower()
        plot_text = (
            f"In this {genre_phrase} tale set in {setting_phrase}, "
            f"{protagonist} must {mission} {stakes}. {review_line}"
        ).strip()

        return PromptComponent(
            language=genre_component.language,
            component_type=PromptComponentType.CENTRAL_PLOT,
            component_key=f"ai_{uuid.uuid4().hex[:10]}",
            text=plot_text,
        )

    def _fallback_components(
        self,
        genre_component: PromptComponent,
        setting_component: PromptComponent,
        display_name: Optional[str],
        user_keywords: list[str],
        peer_keywords: list[str],
        keyword_pool: list[str],
        plot_hint: Optional[PromptComponent],
    ) -> tuple[PromptComponent, PromptComponent]:
        plot_component = self._fallback_plot_component(
            genre_component,
            setting_component,
            display_name,
            user_keywords,
            peer_keywords,
            keyword_pool,
            plot_hint,
        )
        return plot_component, setting_component

    def generate(
        self,
        genre_component: PromptComponent,
        setting_component: PromptComponent,
        user_id: Optional[int],
        plot_hint: Optional[PromptComponent] = None,
    ) -> tuple[PromptComponent, PromptComponent]:
        display_name = self._user_display_name(user_id)
        user_keywords = self._user_keywords(user_id)
        peer_keywords = self._peer_keywords(user_id)
        fallback_keywords = self._fallback_keywords(genre_component, setting_component)
        keyword_pool = list(
            dict.fromkeys(user_keywords + peer_keywords + fallback_keywords + _GENERIC_THEMES)
        )

        try:
            ai_plot, ai_setting = self._generate_via_ai(
                genre_component,
                setting_component,
                plot_hint,
                display_name,
                user_keywords,
                peer_keywords,
                keyword_pool,
                user_id,
            )
        except AIServiceError as exc:
            logger.warning("AI prompt generation failed: %s", exc)
            ai_plot = ai_setting = None
        except Exception as exc:  # pragma: no cover - defensive logging
            logger.warning("Unexpected error during AI prompt generation: %s", exc)
            ai_plot = ai_setting = None

        if ai_plot and ai_setting:
            return ai_plot, ai_setting
        if ai_plot and not ai_setting:
            return ai_plot, setting_component
        if ai_setting and not ai_plot:
            fallback_plot = self._fallback_plot_component(
                genre_component,
                setting_component,
                display_name,
                user_keywords,
                peer_keywords,
                keyword_pool,
                plot_hint,
            )
            return fallback_plot, ai_setting

        return self._fallback_components(
            genre_component,
            setting_component,
            display_name,
            user_keywords,
            peer_keywords,
            keyword_pool,
            plot_hint,
        )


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
    use_ai: bool = False,
    user_id: Optional[int] = None,
) -> Prompt:
    genres = list_component_options(session, language, PromptComponentType.GENRE)
    settings = list_component_options(session, language, PromptComponentType.SETTING)

    genre_component = _choose_component(genres, genre_key)

    plot_component: PromptComponent
    setting_component: PromptComponent

    if use_ai:
        base_setting_component = (
            _choose_component(settings, setting_key)
            if setting_key
            else random.choice(settings)
        )
        plots: Optional[list[PromptComponent]] = None
        plot_hint: Optional[PromptComponent] = None
        if central_plot_key:
            plots = list_component_options(session, language, PromptComponentType.CENTRAL_PLOT)
            plot_hint = _choose_component(plots, central_plot_key)

        composer = AdaptivePlotGenerator(session, language)
        try:
            plot_component, setting_component = composer.generate(
                genre_component,
                base_setting_component,
                user_id,
                plot_hint=plot_hint,
            )
        except Exception as exc:  # pragma: no cover - defensive fallback
            logger.warning("Adaptive prompt generation failed: %s", exc)
            if plots is None:
                plots = list_component_options(session, language, PromptComponentType.CENTRAL_PLOT)
            plot_component = plot_hint or _choose_component(plots, central_plot_key)
            setting_component = base_setting_component
    else:
        setting_component = _choose_component(settings, setting_key)
        plots = list_component_options(session, language, PromptComponentType.CENTRAL_PLOT)
        plot_component = _choose_component(plots, central_plot_key)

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
