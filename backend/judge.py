"""
Judge agent — delivers the final verdict with structured output.
No tools needed; uses with_structured_output for guaranteed JSON schema.
"""
from __future__ import annotations

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, Field

from models import CaseFraming, JudgeVerdict, OpeningArgument, Rebuttal
from prompts import build_judge_system_prompt, build_judge_user_prompt


class _VerdictOutput(BaseModel):
    """Structured verdict output matching frontend expectations."""

    verdictOutcome: str = ""
    winningLabel: str = ""
    confidenceScore: int = 50
    executiveSummary: str = ""
    decisiveFactors: list[str] = Field(default_factory=list)
    conditionsOrNextSteps: list[str] = Field(default_factory=list)


async def run_judge(
    user_prompt: str,
    framing: CaseFraming,
    openings: list[OpeningArgument],
    rebuttals: list[Rebuttal],
    user_context: str,
    gemini_api_key: str,
    model: str,
    temperature: float,
) -> JudgeVerdict:
    """Run the judge agent to deliver a final verdict."""
    llm = ChatGoogleGenerativeAI(
        model=model,
        google_api_key=gemini_api_key,
        temperature=temperature,
    )

    structured_llm = llm.with_structured_output(_VerdictOutput)

    system = build_judge_system_prompt(framing.case_mode.value)
    user = build_judge_user_prompt(
        user_prompt, framing, openings, rebuttals, user_context
    )

    result: _VerdictOutput = await structured_llm.ainvoke(
        [
            SystemMessage(content=system),
            HumanMessage(content=user),
        ]
    )

    return JudgeVerdict(
        verdict_outcome=result.verdictOutcome,
        winning_label=result.winningLabel,
        confidence_score=max(0, min(100, result.confidenceScore)),
        executive_summary=result.executiveSummary,
        decisive_factors=result.decisiveFactors[:5],
        conditions_or_next_steps=result.conditionsOrNextSteps[:5],
    )
