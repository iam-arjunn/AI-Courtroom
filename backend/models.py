"""
Pydantic models for the AI-Courtroom backend.
Serialized to camelCase JSON for frontend compatibility.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from enum import Enum
from typing import Optional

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


# ─── Legacy Single-Case Models ───────────────────────────────────────────────────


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


class SupabaseSetupRequest(CamelModel):
    project_url_or_ref: str
    access_token: str
    table_name: str = "courtroom_history"


class StepProgress(CamelModel):
    state: OrchestratorState
    case_mode: Optional[CaseMode] = None
    message: str
    counsel1_label: Optional[str] = None
    counsel2_label: Optional[str] = None


# ─── Tournament Engine Models ────────────────────────────────────────────────────


class CaseValidationResult(CamelModel):
    is_valid_case: bool
    reason: str = ""


class SourceItem(CamelModel):
    title: str
    url: str


class FactCheckResult(CamelModel):
    status: str = "UNVERIFIED"  # "VERIFIED" | "PARTIAL" | "UNVERIFIED"
    note: str = ""
    flagged_claims: list[str] = Field(default_factory=list)


class JudgeVote(CamelModel):
    judge_role: str
    score_counsel1: float
    score_counsel2: float
    winner_seat: str  # "c1" | "c2"
    winner_candidate: str
    rationale: str
    key_point: str = ""


class TranscriptEntry(CamelModel):
    speaker: str
    seat: str  # "c1" | "c2"
    candidate: str
    turn: int
    argument: str
    verification: Optional[FactCheckResult] = None


class MidTrialQuestion(CamelModel):
    question_id: str
    trial_number: int
    turn: int
    from_counsel: str
    question: str
    purpose: str
    answer: Optional[str] = None


class PrePlanQuestion(CamelModel):
    id: str
    question: str
    purpose: str = ""


class TrialPlan(CamelModel):
    num_trials: int = 1
    turns_per_trial: int = 1
    candidates: list[str] = Field(default_factory=list)
    estimated_tokens: int = 0
    estimated_seconds: int = 0
    rationale: str = ""
    needs_clarification: bool = False
    clarifying_questions: list[PrePlanQuestion] = Field(default_factory=list)


class TrialResult(CamelModel):
    trial_number: int
    counsel1_name: str
    counsel2_name: str
    c1_candidate: str
    c2_candidate: str
    winner_counsel: str
    winner_candidate: str
    loser_candidate: str
    score_counsel1: float
    score_counsel2: float
    key_points: list[str]
    judge_reasoning: str
    summary_for_next_trial: str = ""
    vote_tally: str = ""
    unanimous: bool = True
    jury_votes: list[JudgeVote] = Field(default_factory=list)
    tokens_used: int = 0
    sources: list[SourceItem] = Field(default_factory=list)
    transcript: list[TranscriptEntry] = Field(default_factory=list)


class TournamentVerdict(CamelModel):
    session_id: str
    is_partial: bool
    can_resume: bool
    completed_trials: int
    total_trials: int
    champion_candidate: str
    champion_counsel: str
    executive_summary: str
    decisive_factors: list[str]
    conditions_or_next_steps: list[str]
    tokens_used: int = 0
    estimated_tokens: int = 0
    trials: list[TrialResult] = Field(default_factory=list)
    qa_notes: list[MidTrialQuestion] = Field(default_factory=list)


class TournamentPlanRequest(CamelModel):
    prompt: str
    gemini_api_key: str
    model: str = "gemini-3.5-flash-lite"
    max_trials: int = 5
    max_turns_per_trial: int = 3
    token_limit: int = 16000
    extra_context: str = ""
    skip_clarification: bool = False


class TournamentStartRequest(CamelModel):
    prompt: str
    gemini_api_key: str
    tavily_api_key: str = ""
    model: str = "gemini-3.5-flash-lite"
    advocate_temperature: float = 0.7
    judge_temperature: float = 0.2
    max_trials: int = 5
    max_turns_per_trial: int = 3
    token_limit: int = 16000
    allow_mid_trial_questions: bool = True
    max_questions_per_trial: int = 1
    enable_jury_panel: bool = True
    enable_fact_check: bool = True
    extra_context: str = ""
    plan: Optional[TrialPlan] = None


class TournamentAnswerRequest(CamelModel):
    question_id: str
    answer: str = ""
