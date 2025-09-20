from __future__ import annotations

import logging
from typing import Any, Optional

import requests
from requests import RequestException

from ..config import get_settings


logger = logging.getLogger(__name__)


class AIServiceError(RuntimeError):
    """Raised when communication with the external AI service fails."""


class AIServiceClient:
    """Lightweight HTTP client used to communicate with the AI assistance service."""

    def __init__(
        self,
        *,
        base_url: Optional[str] = None,
        api_key: Optional[str] = None,
        timeout: Optional[float] = None,
    ) -> None:
        settings = get_settings()
        configured_url = base_url or settings.ai_service_url or ""
        self.base_url = configured_url.rstrip("/")
        self.api_key = api_key or settings.ai_service_api_key
        self.timeout = timeout if timeout is not None else settings.ai_service_timeout_seconds

    def _request(self, method: str, path: str, payload: dict[str, Any]) -> dict[str, Any]:
        if not self.base_url:
            raise AIServiceError("AI service URL is not configured")

        path_fragment = path if path.startswith("/") else f"/{path}"
        url = f"{self.base_url}{path_fragment}"
        headers = {"Content-Type": "application/json"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"

        try:
            response = requests.request(
                method=method,
                url=url,
                json=payload,
                headers=headers,
                timeout=self.timeout,
            )
        except RequestException as exc:  # pragma: no cover - network failures are environment specific
            raise AIServiceError(f"Failed to reach AI service: {exc}") from exc

        if response.status_code >= 400:
            raise AIServiceError(
                f"AI service returned status {response.status_code}: {response.text}")

        try:
            data = response.json()
        except ValueError as exc:  # pragma: no cover - defensive
            raise AIServiceError("AI service response could not be decoded as JSON") from exc

        if not isinstance(data, dict):
            raise AIServiceError("AI service returned unexpected payload")
        return data

    def generate_prompt_ideas(
        self,
        *,
        language: str,
        genre: str,
        setting_hint: Optional[str],
        user_profile: dict[str, Any],
        peer_themes: list[str],
        keyword_pool: list[str],
        central_plot_hint: Optional[str] = None,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "language": language,
            "genre": genre,
            "setting_hint": setting_hint,
            "user_profile": user_profile,
            "peer_themes": peer_themes,
            "keyword_pool": keyword_pool,
        }
        if central_plot_hint:
            payload["central_plot_hint"] = central_plot_hint

        logger.debug("Sending prompt idea request to AI service: %s", payload)
        return self._request("POST", "/prompt-ideas", payload)

    def evaluate_story(
        self,
        *,
        language: str,
        story_title: str,
        story_content: str,
        prompt: Optional[dict[str, Any]],
        metrics: dict[str, float],
        keywords: list[str],
        word_count: int,
    ) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "language": language,
            "story": {
                "title": story_title,
                "content": story_content,
            },
            "metrics": metrics,
            "keywords": keywords,
            "word_count": word_count,
        }
        if prompt:
            payload["prompt"] = prompt

        logger.debug("Sending evaluation request to AI service")
        return self._request("POST", "/story-evaluations", payload)
