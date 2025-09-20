from __future__ import annotations

import re
from collections import Counter
from dataclasses import dataclass
from typing import Iterable, Optional

from ..models import Prompt, Story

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


def _prompt_keywords(prompt: Optional[Prompt]) -> set[str]:
    if not prompt:
        return set()
    text = " ".join(
        filter(
            None,
            [prompt.genre_text, prompt.central_plot_text, prompt.setting_text],
        )
    )
    words = _tokenize_words(text)
    common_words = {
        "the",
        "a",
        "and",
        "to",
        "of",
        "in",
        "on",
        "with",
        "for",
        "is",
        "are",
        "that",
    }
    return {word for word in words if word not in common_words}


def _prompt_adherence(words: set[str], prompt: Optional[Prompt]) -> float:
    keywords = _prompt_keywords(prompt)
    if not keywords:
        return 100.0
    matches = sum(1 for keyword in keywords if keyword in words)
    return (matches / len(keywords)) * 100


def _subjective_score(words: list[str], base_scores: dict[str, float]) -> float:
    word_counts = Counter(words)
    positive = sum(word_counts[word] for word in POSITIVE_WORDS)
    negative = sum(word_counts[word] for word in NEGATIVE_WORDS)
    sentiment_delta = (positive - negative) * 5
    combined = 0.3 * base_scores["readability"] + 0.3 * base_scores["style"] + 0.2 * base_scores["grammar"]
    subjective = combined + sentiment_delta
    return max(0.0, min(100.0, subjective))


def evaluate_story(story: Story, prompt: Optional[Prompt]) -> EvaluationResult:
    sentences = _split_sentences(story.content)
    words = _tokenize_words(story.content)
    word_count = len(words)
    sentence_count = len(sentences)
    syllable_count = sum(_count_syllables(word) for word in words)

    readability = _flesch_reading_ease(word_count, sentence_count, syllable_count)
    readability = max(0.0, min(100.0, readability))

    diversity = _lexical_diversity(words)
    avg_sentence_length = _average_sentence_length(word_count, sentence_count)
    lexical_score = diversity * 100
    sentence_balance = max(0.0, 100.0 - abs(avg_sentence_length - 18) * 5)
    style = 0.6 * lexical_score + 0.4 * sentence_balance
    style = max(0.0, min(100.0, style))

    capital_ratio = _capitalization_ratio(sentences)
    punctuation_ratio = _punctuation_ratio(sentences)
    grammar = max(0.0, min(100.0, (capital_ratio + punctuation_ratio) / 2 * 100))

    prompt_adherence = max(0.0, min(100.0, _prompt_adherence(set(words), prompt)))

    base_scores = {
        "readability": readability,
        "style": style,
        "grammar": grammar,
        "prompt_adherence": prompt_adherence,
    }
    subjective = _subjective_score(words, base_scores)

    overall = (readability + style + grammar + prompt_adherence + subjective) / 5

    suggestions: list[dict[str, str]] = []
    if readability < 60:
        suggestions.append(
            {
                "category": "readability",
                "message": "Shorten sentences and simplify vocabulary to improve readability.",
            }
        )
    if style < 60:
        suggestions.append(
            {
                "category": "style",
                "message": "Experiment with varied vocabulary and sentence structures for a richer style.",
            }
        )
    if grammar < 70:
        suggestions.append(
            {
                "category": "grammar",
                "message": "Review capitalisation and sentence endings to polish grammar.",
            }
        )
    if prompt_adherence < 70 and prompt is not None:
        suggestions.append(
            {
                "category": "prompt",
                "message": "Weave more elements from the prompt into the story to stay on theme.",
            }
        )
    if subjective < 55:
        suggestions.append(
            {
                "category": "voice",
                "message": "Build emotional stakes or vivid imagery to better engage readers.",
            }
        )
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
