from __future__ import annotations

from collections import defaultdict
from typing import Dict, List, Tuple

from sqlmodel import Session, select

from ..models import Story, StoryEvaluation

ScoreDict = Dict[str, float]


def _latest_evaluations(
    session: Session, user_id: int
) -> List[Tuple[StoryEvaluation, Story]]:
    stmt = (
        select(StoryEvaluation, Story)
        .join(Story, StoryEvaluation.story_id == Story.id)
        .where(Story.user_id == user_id)
        .order_by(StoryEvaluation.created_at)
    )
    evaluations: dict[int, Tuple[StoryEvaluation, Story]] = {}
    for evaluation, story in session.exec(stmt):
        current = evaluations.get(story.id)
        if current is None or evaluation.created_at > current[0].created_at:
            evaluations[story.id] = (evaluation, story)
    return list(evaluations.values())


def build_user_stats(session: Session, user_id: int) -> dict:
    evaluation_pairs = _latest_evaluations(session, user_id)
    if not evaluation_pairs:
        return {
            "user_id": user_id,
            "totals": {name: 0.0 for name in ["readability", "style", "grammar", "subjective", "overall"]},
            "averages": {name: 0.0 for name in ["readability", "style", "grammar", "subjective", "overall"]},
            "story_count": 0,
            "trend": [],
            "recommendations": ["Add a story and request an evaluation to see personalised guidance."],
        }

    totals: ScoreDict = defaultdict(float)
    trend = []
    for evaluation, story in sorted(
        evaluation_pairs, key=lambda pair: pair[0].created_at
    ):
        totals["readability"] += evaluation.readability_score
        totals["style"] += evaluation.style_score
        totals["grammar"] += evaluation.grammar_score
        totals["subjective"] += evaluation.subjective_score
        totals["overall"] += evaluation.overall_score
        trend.append(
            {
                "story_id": story.id,
                "story_title": story.title,
                "created_at": evaluation.created_at,
                "readability": evaluation.readability_score,
                "style": evaluation.style_score,
                "grammar": evaluation.grammar_score,
                "subjective": evaluation.subjective_score,
                "overall": evaluation.overall_score,
            }
        )

    story_count = len(evaluation_pairs)
    averages = {key: round(totals[key] / story_count, 2) for key in totals}

    recommendations: list[str] = []
    sorted_metrics = sorted(
        ((key, averages[key]) for key in ["readability", "style", "grammar", "subjective"]),
        key=lambda item: item[1],
    )
    for key, score in sorted_metrics[:2]:
        if score < 75:
            if key == "readability":
                recommendations.append(
                    "Practice writing shorter sentences and experiment with different pacing."
                )
            elif key == "style":
                recommendations.append(
                    "Try prompts that encourage descriptive language to diversify your style."
                )
            elif key == "grammar":
                recommendations.append(
                    "Focus on proofreading for punctuation and sentence boundaries."
                )
            elif key == "subjective":
                recommendations.append(
                    "Lean into emotional stakes and character voice to boost subjective appeal."
                )
    if not recommendations:
        recommendations.append(
            "Maintain the momentum—consider exploring new genres to stretch your skills."
        )

    return {
        "user_id": user_id,
        "totals": {key: round(totals[key], 2) for key in totals},
        "averages": averages,
        "story_count": story_count,
        "trend": trend,
        "recommendations": recommendations,
    }
