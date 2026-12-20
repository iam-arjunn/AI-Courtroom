"""
Pydantic models for the AI-Courtroom backend.
Serialized to camelCase JSON for frontend compatibility.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional

from pydantic import BaseModel, ConfigDict, Field


# ─── camelCase alias helper ─────────────────────────────────────────────────────

def _to_camel(snake: str) -> str:
    parts = snake.split("_")
    return parts[0] + "".join(w.capitalize() for w in parts[1:])


class CamelModel(BaseModel):
    """Base model that serializes to camelCase JSON."""

    model_config = ConfigDict(
        alias_generator=_to_camel,
        populate_by_name=True,
    )


# ─── Enums ───────────────────────────────────────────────────────────────────────


class CaseMode(str, Enum):
    SINGLE_IDEA = "SINGLE_IDEA"
    THIS_VS_THAT = "THIS_VS_THAT"


class OrchestratorState(str, Enum):
    IDLE = "IDLE"
    FRAMING = "FRAMING"
    CLARIFYING = "CLARIFYING"
    OPENING_ARGUMENTS = "OPENING_ARGUMENTS"
    REBUTTALS = "REBUTTALS"
    DELIBERATING = "DELIBERATING"
    COMPLETED = "COMPLETED"
    ERROR = "ERROR"


# ─── Stage Outputs ───────────────────────────────────────────────────────────────


class CaseFraming(CamelModel):
    case_mode: CaseMode
    case_title: str
    counsel1_label: str
    counsel2_label: str
    counsel1_thesis: str
    counsel2_thesis: str


class ClarifyingQuestion(CamelModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    question: str
    from_counsel: str
    purpose: str


class ClarifyingAnswer(CamelModel):
    id: str
    question: str
    answer: str


class OpeningArgument(CamelModel):
    counsel_label: str
    points: list[str]
    sources: list[str] = Field(default_factory=list)


class Rebuttal(CamelModel):
    counsel_label: str
    rebuttal_points: list[str]
    sources: list[str] = Field(default_factory=list)


class JudgeVerdict(CamelModel):
    verdict_outcome: str
    winning_label: str
    confidence_score: int
    executive_summary: str
    decisive_factors: list[str]
    conditions_or_next_steps: list[str]


class CourtCase(CamelModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_prompt: str
    framing: CaseFraming
    clarifying_answers: list[ClarifyingAnswer] = Field(default_factory=list)
    opening_arguments: list[OpeningArgument]
    rebuttals: list[Rebuttal]
    verdict: JudgeVerdict
    created_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )


# ─── API Request / Response Models ───────────────────────────────────────────────


class CaseStartRequest(CamelModel):
    prompt: str
    gemini_api_key: str
    tavily_api_key: str = ""
    model: str = "gemini-3.5-flash-lite"
    advocate_temperature: float = 0.8
    judge_temperature: float = 0.2


class ClarifyRequest(CamelModel):
    answers: list[ClarifyingAnswer]


class TestConnectionRequest(CamelModel):
    gemini_api_key: str
    model: str = "gemini-3.5-flash-lite"


class StepProgress(CamelModel):
    state: OrchestratorState
    case_mode: Optional[CaseMode] = None
    message: str
    counsel1_label: Optional[str] = None
    counsel2_label: Optional[str] = None
