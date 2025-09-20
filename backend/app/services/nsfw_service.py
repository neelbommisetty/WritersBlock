from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable


NSFW_PATTERNS: dict[str, Iterable[str]] = {
    "sexual_content": [
        r"\bsex\b",
        r"sexual",
        r"explicit",
        r"erotic",
        r"\borgasm",
        r"\bnaked",
        r"\bnude",
        r"\bnsfw\b",
        r"\bbedroom\b",
        r"\bbreasts?\b",
        r"\bgenitals?\b",
        r"\bintimate\b",
    ],
    "adult_restriction": [
        r"18\s*\+",
        r"age\s*restricted",
        r"\badult\b",
        r"mature\s+audiences",
    ],
    "graphic_violence": [
        r"\bblood\b",
        r"\bgore\b",
        r"\bdismember",
        r"\bdecapitat",
        r"\bgraphic\s+violence\b",
    ],
}


COMPILED_PATTERNS: dict[str, list[re.Pattern[str]]] = {
    category: [re.compile(pattern, re.IGNORECASE) for pattern in patterns]
    for category, patterns in NSFW_PATTERNS.items()
}


@dataclass
class NSFWDetectionResult:
    flagged: bool
    confidence: float
    matched_categories: list[str]


def detect_nsfw(title: str, content: str) -> NSFWDetectionResult:
    """A lightweight keyword-based detector for NSFW content.

    The heuristic is intentionally simple: if any of the configured patterns
    match the combined title/content the story is considered NSFW. The more
    categories that match, the higher the confidence score (capped at 1.0).
    """

    text = f"{title}\n{content}" if content else title
    matched_categories: list[str] = []
    total_matches = 0

    for category, patterns in COMPILED_PATTERNS.items():
        category_matches = 0
        for pattern in patterns:
            if pattern.search(text):
                category_matches += 1
        if category_matches:
            matched_categories.append(category)
            total_matches += category_matches

    flagged = bool(matched_categories)
    # Scale confidence by the number of matched categories/patterns.
    confidence = min(1.0, (len(matched_categories) * 0.35) + (total_matches * 0.1)) if flagged else 0.0

    return NSFWDetectionResult(flagged=flagged, confidence=confidence, matched_categories=matched_categories)

