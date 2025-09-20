from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass
import logging
from typing import Any, Iterable, Optional

from ..models import Prompt, Story
from .ai_service import AIServiceClient, AIServiceError

logger = logging.getLogger(__name__)

VOWELS = "aeiouy"
POSITIVE_WORDS = {
    "vivid",
    "compelling",
    "engaging",
    "moving",
    "inventive",
    "gripping",
    "immersive",
    "dynamic",
    "evocative",
    "surprising",
    "lyrical",
    "resonant",
    "nuanced",
    "vibrant",
    "atmospheric",
    "whimsical",
    "layered",
    "expansive",
    "playful",
    "bold",
    "heartfelt",
}
NEGATIVE_WORDS = {
    "confusing",
    "dull",
    "flat",
    "predictable",
    "awkward",
    "weak",
    "slow",
    "boring",
    "derivative",
    "incoherent",
    "shallow",
    "uneven",
    "hollow",
    "melodramatic",
    "cliched",
    "cliche",
    "disjointed",
    "overwrought",
}

PROMPT_STOPWORDS = {
    "the",
    "and",
    "with",
    "that",
    "into",
    "from",
    "this",
    "those",
    "their",
    "they",
    "your",
    "must",
    "will",
    "have",
    "before",
    "after",
    "across",
    "through",
    "among",
    "story",
    "stories",
    "tale",
    "voice",
    "world",
    "reader",
    "readers",
    "peers",
    "feedback",
    "guided",
    "personalised",
    "personalized",
    "ai",
    "set",
    "within",
    "every",
}


@dataclass
class EvaluationResult:
    readability: float
    style: float
    grammar: float
    prompt_adherence: float
    subjective: float
    overall: float
    suggestions: list[dict[str, str]]


def _split_sentences(text: str) -> list[str]:
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    sentences = [s.strip() for s in sentences if s.strip()]
    return sentences or [text.strip()] if text.strip() else []


def _tokenize_words(text: str) -> list[str]:
    return re.findall(r"[\w']+", text.lower())


def _count_syllables(word: str) -> int:
    word = word.lower()
    if len(word) <= 3:
        return 1
    count = 0
    prev_was_vowel = False
    for char in word:
        is_vowel = char in VOWELS
        if is_vowel and not prev_was_vowel:
            count += 1
        prev_was_vowel = is_vowel
    if word.endswith("e"):
        count = max(1, count - 1)
    return count or 1


def _flesch_reading_ease(word_count: int, sentence_count: int, syllable_count: int) -> float:
    if word_count == 0 or sentence_count == 0:
        return 0.0
    return 206.835 - 1.015 * (word_count / sentence_count) - 84.6 * (syllable_count / word_count)


def _lexical_diversity(words: list[str]) -> float:
    if not words:
        return 0.0
    unique_words = len(set(words))
    return unique_words / len(words)


def _average_sentence_length(word_count: int, sentence_count: int) -> float:
    if sentence_count == 0:
        return 0.0
    return word_count / sentence_count


def _capitalization_ratio(sentences: Iterable[str]) -> float:
    total = 0
    capitalized = 0
    for sentence in sentences:
        stripped = sentence.strip()
        if not stripped:
            continue
        total += 1
        if stripped[0].isupper():
            capitalized += 1
    if total == 0:
        return 0.0
    return capitalized / total


def _punctuation_ratio(sentences: Iterable[str]) -> float:
    endings = {".", "!", "?"}
    total = 0
    correct = 0
    for sentence in sentences:
        stripped = sentence.strip()
        if not stripped:
            continue
        total += 1
        if stripped[-1] in endings:
            correct += 1
    if total == 0:
        return 0.0
    return correct / total


def _split_component_key(key: Optional[str]) -> list[str]:
    if not key:
        return []
    parts = re.split(r"[\W_]+", key.lower())
    return [part for part in parts if part and part not in PROMPT_STOPWORDS]


def _extract_prompt_keywords(text: str, limit: int = 12) -> list[str]:
    tokens = _tokenize_words(text)
    counts = Counter(token for token in tokens if token not in PROMPT_STOPWORDS and len(token) > 2)
    keywords: list[str] = []
    for word, _ in counts.most_common():
        if word not in keywords:
            keywords.append(word)
        if len(keywords) >= limit:
            break
    return keywords


def _prompt_keywords(prompt: Optional[Prompt]) -> set[str]:
    if not prompt:
        return set()
    combined_text = " ".join(
        filter(
            None,
            [prompt.genre_text, prompt.central_plot_text, prompt.setting_text],
        )
    )
    ordered_keywords: list[str] = []
    for word in _extract_prompt_keywords(combined_text):
        if word not in ordered_keywords:
            ordered_keywords.append(word)
    for key in (prompt.genre_key, prompt.setting_key, prompt.central_plot_key):
        for part in _split_component_key(key):
            if part not in ordered_keywords:
                ordered_keywords.append(part)
    return set(ordered_keywords[:15])


def _setting_keywords(prompt: Optional[Prompt]) -> set[str]:
    if not prompt:
        return set()
    keywords = _extract_prompt_keywords(prompt.setting_text or "", limit=8)
    if not keywords:
        keywords = _split_component_key(prompt.setting_key)
    return set(keywords)


def _worldbuilding_resonance(words: set[str], prompt: Optional[Prompt]) -> float:
    if not prompt:
        return 50.0
    setting_keywords = _setting_keywords(prompt)
    if not setting_keywords:
        return 50.0
    matches = len(words & setting_keywords)
    coverage = matches / len(setting_keywords)
    base = 35.0 + coverage * 65.0
    return max(0.0, min(100.0, base))


def _prompt_adherence(words: set[str], prompt: Optional[Prompt]) -> float:
    keywords = _prompt_keywords(prompt)
    if not keywords:
        return 100.0
    matches = sum(1 for keyword in keywords if keyword in words)
    return (matches / len(keywords)) * 100


def _coerce_score(value: Any) -> Optional[float]:
    if isinstance(value, (int, float)):
        return float(value)
    if isinstance(value, str):
        try:
            return float(value.strip())
        except ValueError:
            return None
    return None


def _clamp_score(value: float, lower: float = 0.0, upper: float = 100.0) -> float:
    return max(lower, min(upper, value))


def _coerce_suggestions(payload: Any) -> list[dict[str, str]]:
    suggestions: list[dict[str, str]] = []
    if isinstance(payload, list):
        for item in payload:
            if isinstance(item, dict):
                message = item.get("message") or item.get("text") or item.get("suggestion")
                if isinstance(message, str):
                    message = message.strip()
                else:
                    message = None
                if not message:
                    continue
                category = (
                    item.get("category")
                    or item.get("label")
                    or item.get("type")
                    or "overall"
                )
                suggestions.append({"category": str(category), "message": message})
            elif isinstance(item, str):
                stripped = item.strip()
                if stripped:
                    suggestions.append({"category": "overall", "message": stripped})
    elif isinstance(payload, dict):
        message = payload.get("message") or payload.get("text")
        if isinstance(message, str) and message.strip():
            category = payload.get("category") or payload.get("label") or "overall"
            suggestions.append({"category": str(category), "message": message.strip()})
    elif isinstance(payload, str):
        stripped = payload.strip()
        if stripped:
            suggestions.append({"category": "overall", "message": stripped})
    return suggestions


def _prompt_payload(prompt: Optional[Prompt]) -> Optional[dict[str, Any]]:
    if not prompt:
        return None
    payload: dict[str, Any] = {
        "language": prompt.language,
        "genre": prompt.genre_text,
        "genre_key": prompt.genre_key,
        "central_plot": prompt.central_plot_text,
        "central_plot_key": prompt.central_plot_key,
        "setting": prompt.setting_text,
        "setting_key": prompt.setting_key,
        "keywords": sorted(_prompt_keywords(prompt)),
    }
    if getattr(prompt, "id", None) is not None:
        payload["id"] = prompt.id
    return payload


def _subjective_score(words: list[str], base_scores: dict[str, float]) -> float:
    word_counts = Counter(words)
    positive = sum(word_counts[word] for word in POSITIVE_WORDS)
    negative = sum(word_counts[word] for word in NEGATIVE_WORDS)
    sentiment_delta = (positive - negative) * 5
    combined = (
        0.25 * base_scores["readability"]
        + 0.25 * base_scores["style"]
        + 0.15 * base_scores["grammar"]
        + 0.2 * base_scores["prompt_adherence"]
        + 0.15 * base_scores.get("worldbuilding", base_scores["prompt_adherence"])
    )
    subjective = combined + sentiment_delta
    return max(0.0, min(100.0, subjective))


def evaluate_story(story: Story, prompt: Optional[Prompt]) -> EvaluationResult:
    sentences = _split_sentences(story.content)
    words = _tokenize_words(story.content)
    word_set = set(words)
    word_count = len(words)
    sentence_count = len(sentences)
    syllable_count = sum(_count_syllables(word) for word in words)

    readability = _clamp_score(_flesch_reading_ease(word_count, sentence_count, syllable_count))

    diversity = _lexical_diversity(words)
    avg_sentence_length = _average_sentence_length(word_count, sentence_count)
    lexical_score = diversity * 100
    sentence_balance = max(0.0, 100.0 - abs(avg_sentence_length - 18) * 5)
    worldbuilding = _worldbuilding_resonance(word_set, prompt)
    style = _clamp_score(0.45 * lexical_score + 0.25 * sentence_balance + 0.3 * worldbuilding)

    capital_ratio = _capitalization_ratio(sentences)
    punctuation_ratio = _punctuation_ratio(sentences)
    grammar = _clamp_score((capital_ratio + punctuation_ratio) / 2 * 100)

    prompt_adherence = _clamp_score(_prompt_adherence(word_set, prompt))

    base_scores = {
        "readability": readability,
        "style": style,
        "grammar": grammar,
        "prompt_adherence": prompt_adherence,
        "worldbuilding": worldbuilding,
    }
    subjective = _subjective_score(words, base_scores)
    metrics_payload = {**base_scores, "subjective": subjective}
    story_keywords = [
        word for word, _ in Counter(word for word in words if len(word) > 3).most_common(25)
    ]

    ai_suggestions: list[dict[str, str]] = []
    summary: Optional[str] = None

    try:
        ai_client = AIServiceClient()
        ai_response = ai_client.evaluate_story(
            language=story.language,
            story_title=story.title,
            story_content=story.content,
            prompt=_prompt_payload(prompt),
            metrics=metrics_payload,
            keywords=story_keywords,
            word_count=word_count,
        )
    except AIServiceError as exc:
        logger.warning("AI evaluation service failed: %s", exc)
    except Exception as exc:  # pragma: no cover - defensive logging
        logger.warning("Unexpected error during AI evaluation: %s", exc)
    else:
        ai_scores = ai_response.get("scores", {}) if isinstance(ai_response, dict) else {}
        overrides = {
            "readability": readability,
            "style": style,
            "grammar": grammar,
            "prompt_adherence": prompt_adherence,
            "subjective": subjective,
        }
        for key in overrides:
            override_value = _coerce_score(ai_scores.get(key)) if ai_scores else None
            if override_value is not None:
                overrides[key] = _clamp_score(override_value)
        readability = overrides["readability"]
        style = overrides["style"]
        grammar = overrides["grammar"]
        prompt_adherence = overrides["prompt_adherence"]
        subjective = overrides["subjective"]

        summary_value = ai_response.get("summary") if isinstance(ai_response, dict) else None
        if isinstance(summary_value, str) and summary_value.strip():
            summary = summary_value.strip()

        if isinstance(ai_response, dict):
            for key in ("suggestions", "feedback", "guidance"):
                ai_suggestions.extend(_coerce_suggestions(ai_response.get(key)))
            ai_suggestions.extend(_coerce_suggestions(ai_response.get("analysis")))
            ai_suggestions.extend(_coerce_suggestions(ai_response.get("notes")))

    overall = (readability + style + grammar + prompt_adherence + subjective) / 5

    heuristic_suggestions: list[dict[str, str]] = []
    if readability < 60:
        heuristic_suggestions.append(
            {
                "category": "readability",
                "message": "Shorten sentences and simplify vocabulary to improve readability.",
            }
        )
    if style < 60:
        heuristic_suggestions.append(
            {
                "category": "style",
                "message": "Experiment with varied vocabulary and sentence structures for a richer style.",
            }
        )
    if grammar < 70:
        heuristic_suggestions.append(
            {
                "category": "grammar",
                "message": "Review capitalisation and sentence endings to polish grammar.",
            }
        )
    if worldbuilding < 55 and prompt is not None:
        heuristic_suggestions.append(
            {
                "category": "worldbuilding",
                "message": "Deepen the prompt's setting details to take advantage of the expanded worldbuilding cues.",
            }
        )
    if prompt_adherence < 70 and prompt is not None:
        prompt_message = "Weave more elements from the prompt into the story to stay on theme."
        if prompt.central_plot_key and prompt.central_plot_key.startswith("ai_"):
            prompt_message = (
                "Lean into the personalised prompt cues—reader feedback themes and bespoke imagery—to stay aligned."
            )
        heuristic_suggestions.append(
            {
                "category": "prompt",
                "message": prompt_message,
            }
        )
    if subjective < 55:
        heuristic_suggestions.append(
            {
                "category": "voice",
                "message": "Build emotional stakes or vivid imagery to better engage readers.",
            }
        )

    suggestions: list[dict[str, str]] = []
    if summary:
        suggestions.append({"category": "summary", "message": summary})
    if ai_suggestions:
        suggestions.extend(ai_suggestions)

    if heuristic_suggestions:
        existing_categories = {item["category"] for item in suggestions}
        for hint in heuristic_suggestions:
            if hint["category"] not in existing_categories:
                suggestions.append(hint)
                existing_categories.add(hint["category"])

    if not suggestions:
        suggestions.append(
            {
                "category": "overall",
                "message": "Great balance of craft and adherence to the prompt! Consider sharing for peer feedback.",
            }
        )

    return EvaluationResult(
        readability=round(readability, 2),
        style=round(style, 2),
        grammar=round(grammar, 2),
        prompt_adherence=round(prompt_adherence, 2),
        subjective=round(subjective, 2),
        overall=round(overall, 2),
        suggestions=suggestions,
    )
