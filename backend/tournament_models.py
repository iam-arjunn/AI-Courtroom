from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class TrialSettings(BaseModel):
    max_trials: int = Field(default=5, ge=1, le=20)
    max_turns_per_trial: int = Field(default=4, ge=1, le=10)
    token_limit: int = Field(default=16000, ge=2000, le=200000)


class TrialPlanRequest(BaseModel):
    prompt: str
    clarifications: Optional[str] = ""
    settings: TrialSettings = Field(default_factory=TrialSettings)
    model: str = "gemini-3.5-flash-lite"


class TrialPlanResponse(BaseModel):
    num_trials: int
    turns_per_trial: int
    estimated_tokens: int
    estimated_seconds: int
    total_calls: int
    token_limit: int
    candidates: List[str]
    reasoning: str


class TrialTurn(BaseModel):
    speaker: Literal["A1", "A2"]
    candidate: str
    turn: int
    argument: str


class TrialResult(BaseModel):
    trial_number: int
    a1_candidate: str
    a2_candidate: str
    winner_agent: Literal["A1", "A2"]
    winner_candidate: str
    loser_candidate: str
    score_a1: float
    score_a2: float
    judge_reasoning: str
    transcript: List[TrialTurn]


class TournamentResponse(BaseModel):
    final_winner: str
    final_agent: Literal["A1", "A2"]
    total_trials: int
    trials: List[TrialResult]
    summary: str
