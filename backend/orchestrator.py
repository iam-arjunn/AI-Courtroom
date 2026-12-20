"""
Courtroom orchestrator — manages the 5-stage FSM with SSE event streaming.

Stages:
  1. FRAMING       — classify case, search for top contenders, generate clarifying questions
  2. CLARIFYING    — (optional) wait for user answers to personalize the debate
  3. OPENING       — both advocates research & present 3-point opening arguments (parallel)
  4. REBUTTALS     — both advocates cross-examine the opponent's opening (parallel)
  5. DELIBERATING  — the judge reviews the full record and delivers the verdict
"""
from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass, field
from typing import Any, Optional

from models import (
    CaseStartRequest,
    ClarifyingAnswer,
    CourtCase,
)
from framer import run_framing
from advocate import run_advocate_opening, run_advocate_rebuttal
from judge import run_judge


@dataclass
class CaseState:
    """In-memory state for an active courtroom proceeding."""

    case_id: str
    request: CaseStartRequest
    event_queue: asyncio.Queue[dict[str, str]] = field(default_factory=asyncio.Queue)
    clarify_event: asyncio.Event = field(default_factory=asyncio.Event)
    clarify_answers: list[ClarifyingAnswer] = field(default_factory=list)
    cancelled: bool = False
    completed_case: Optional[CourtCase] = None
    task: Optional[asyncio.Task[None]] = None

    async def push_event(self, event_type: str, data: Any) -> None:
        """Push an SSE event to the queue."""
        await self.event_queue.put(
            {
                "event": event_type,
                "data": json.dumps(data, default=str),
            }
        )


# Global in-memory case store
active_cases: dict[str, CaseState] = {}


def _format_user_context(answers: list[ClarifyingAnswer]) -> str:
    """Format clarification answers into a context string for agents."""
    if not answers:
        return ""
    lines = ["The user provided the following personal context:"]
    for a in answers:
        lines.append(f"Q: {a.question}")
        lines.append(f"A: {a.answer}")
        lines.append("")
    return "\n".join(lines)


async def run_case_orchestrator(case_state: CaseState) -> None:
    """Execute the full 5-stage courtroom FSM."""
    req = case_state.request
    framing_snapshot: dict[str, Optional[str]] = {
        "caseMode": None,
        "counsel1Label": None,
        "counsel2Label": None,
    }

    try:
        # ─── STAGE 1: FRAMING ────────────────────────────────────────
        await case_state.push_event(
            "progress",
            {
                "state": "FRAMING",
                "message": (
                    "Researching contenders and establishing legal framing..."
                    if req.tavily_api_key.strip()
                    else "Analyzing case facts and establishing legal framing..."
                ),
                **framing_snapshot,
            },
        )

        framing, questions = await run_framing(
            user_input=req.prompt,
            gemini_api_key=req.gemini_api_key,
            model=req.model,
            tavily_api_key=req.tavily_api_key,
        )

        if case_state.cancelled:
            return

        framing_snapshot = {
            "caseMode": framing.case_mode.value,
            "counsel1Label": framing.counsel1_label,
            "counsel2Label": framing.counsel2_label,
        }

        await case_state.push_event("framing", framing.model_dump(by_alias=True))

        await case_state.push_event(
            "progress",
            {
                "state": "FRAMING",
                "message": (
                    f'Docket established: "{framing.case_title}". '
                    f"Summoning advocates..."
                ),
                **framing_snapshot,
            },
        )

        # ─── STAGE 2: CLARIFYING (if questions exist) ────────────────
        user_context = ""
        if questions:
            await case_state.push_event(
                "progress",
                {
                    "state": "CLARIFYING",
                    "message": "Advocates have questions to understand your personal context...",
                    **framing_snapshot,
                },
            )

            questions_data = [q.model_dump(by_alias=True) for q in questions]
            await case_state.push_event("clarifying", {"questions": questions_data})

            # Wait for user to submit answers (or skip)
            await case_state.clarify_event.wait()

            if case_state.cancelled:
                return

            user_context = _format_user_context(case_state.clarify_answers)

        # ─── STAGE 3: OPENING ARGUMENTS (parallel) ───────────────────
        if case_state.cancelled:
            return

        await case_state.push_event(
            "progress",
            {
                "state": "OPENING_ARGUMENTS",
                "message": (
                    f"{framing.counsel1_label} and {framing.counsel2_label} "
                    f"researching and preparing opening arguments..."
                ),
                **framing_snapshot,
            },
        )

        opening1, opening2 = await asyncio.gather(
            run_advocate_opening(
                counsel_number=1,
                framing=framing,
                user_context=user_context,
                gemini_api_key=req.gemini_api_key,
                tavily_api_key=req.tavily_api_key,
                model=req.model,
                temperature=req.advocate_temperature,
            ),
            run_advocate_opening(
                counsel_number=2,
                framing=framing,
                user_context=user_context,
                gemini_api_key=req.gemini_api_key,
                tavily_api_key=req.tavily_api_key,
                model=req.model,
                temperature=req.advocate_temperature,
            ),
        )

        if case_state.cancelled:
            return

        await case_state.push_event(
            "opening",
            {"counselNumber": 1, **opening1.model_dump(by_alias=True)},
        )
        await case_state.push_event(
            "opening",
            {"counselNumber": 2, **opening2.model_dump(by_alias=True)},
        )

        # ─── STAGE 4: REBUTTALS (parallel) ───────────────────────────
        await case_state.push_event(
            "progress",
            {
                "state": "REBUTTALS",
                "message": "Advocates cross-examining opposing arguments...",
                **framing_snapshot,
            },
        )

        rebuttal1, rebuttal2 = await asyncio.gather(
            run_advocate_rebuttal(
                counsel_number=1,
                framing=framing,
                opponent_opening=opening2,
                user_context=user_context,
                gemini_api_key=req.gemini_api_key,
                tavily_api_key=req.tavily_api_key,
                model=req.model,
                temperature=req.advocate_temperature,
            ),
            run_advocate_rebuttal(
                counsel_number=2,
                framing=framing,
                opponent_opening=opening1,
                user_context=user_context,
                gemini_api_key=req.gemini_api_key,
                tavily_api_key=req.tavily_api_key,
                model=req.model,
                temperature=req.advocate_temperature,
            ),
        )

        if case_state.cancelled:
            return

        await case_state.push_event(
            "rebuttal",
            {"counselNumber": 1, **rebuttal1.model_dump(by_alias=True)},
        )
        await case_state.push_event(
            "rebuttal",
            {"counselNumber": 2, **rebuttal2.model_dump(by_alias=True)},
        )

        # ─── STAGE 5: DELIBERATING ───────────────────────────────────
        await case_state.push_event(
            "progress",
            {
                "state": "DELIBERATING",
                "message": "The Judge is deliberating over the trial record...",
                **framing_snapshot,
            },
        )

        verdict = await run_judge(
            user_prompt=req.prompt,
            framing=framing,
            openings=[opening1, opening2],
            rebuttals=[rebuttal1, rebuttal2],
            user_context=user_context,
            gemini_api_key=req.gemini_api_key,
            model=req.model,
            temperature=req.judge_temperature,
        )

        if case_state.cancelled:
            return

        # ─── ASSEMBLY & COMPLETION ───────────────────────────────────
        completed = CourtCase(
            id=case_state.case_id,
            user_prompt=req.prompt,
            framing=framing,
            clarifying_answers=case_state.clarify_answers,
            opening_arguments=[opening1, opening2],
            rebuttals=[rebuttal1, rebuttal2],
            verdict=verdict,
        )

        case_state.completed_case = completed

        await case_state.push_event("verdict", verdict.model_dump(by_alias=True))

        await case_state.push_event(
            "progress",
            {
                "state": "COMPLETED",
                "message": f"Proceedings concluded. Verdict: {verdict.verdict_outcome}.",
                **framing_snapshot,
            },
        )

        await case_state.push_event("complete", completed.model_dump(by_alias=True))

    except asyncio.CancelledError:
        return
    except Exception as e:
        if case_state.cancelled:
            return
        error_msg = str(e)
        await case_state.push_event(
            "progress",
            {
                "state": "ERROR",
                "message": error_msg,
                **framing_snapshot,
            },
        )
        await case_state.push_event("error", {"message": error_msg})
