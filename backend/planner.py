"""
4th Agent — Trial Strategist / Planner.
Evaluates prompt complexity against user hard limits (maxTrials, maxTurnsPerTrial, tokenLimit),
checks for missing critical scope facts (e.g., country/market), uses strict structured output
with retry/backoff, and clamps output in Python.
"""
from __future__ import annotations

import re

from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, Field

from llm_utils import extract_text, invoke_structured_with_retry
from models import PrePlanQuestion, TrialPlan


def estimate_tokens(num_trials: int, turns_per_trial: int) -> int:
    return num_trials * ((2 * turns_per_trial * 350) + 450)


def estimate_seconds(num_trials: int, turns_per_trial: int) -> int:
    calls_per_trial = (2 * turns_per_trial) + 1
    total_calls = num_trials * calls_per_trial
    return int(total_calls * 2.8)


def clamp_plan(
    num_trials: int,
    turns_per_trial: int,
    candidates: list[str],
    max_trials: int,
    max_turns_per_trial: int,
    token_limit: int,
) -> tuple[int, int, list[str], int, int]:
    """Enforce hard Python clamping so estimates never exceed user limits."""
    max_trials = max(1, int(max_trials))
    max_turns_per_trial = max(1, int(max_turns_per_trial))
    token_limit = max(1150, int(token_limit))

    t = max(1, min(int(num_trials), max_trials))
    turns = max(1, min(int(turns_per_trial), max_turns_per_trial))

    while estimate_tokens(t, turns) > token_limit and turns > 1:
        turns -= 1
    while estimate_tokens(t, turns) > token_limit and t > 1:
        t -= 1

    clean: list[str] = []
    seen: set[str] = set()
    for c in candidates:
        name = str(c).strip()
        if not name:
            continue
        key = name.lower()
        if key not in seen:
            seen.add(key)
            clean.append(name)

    needed = t + 1
    if len(clean) < needed:
        base_idx = len(clean) + 1
        while len(clean) < needed:
            fallback = f"Option {chr(64 + base_idx) if base_idx <= 26 else base_idx}"
            if fallback.lower() not in seen:
                seen.add(fallback.lower())
                clean.append(fallback)
            base_idx += 1
    elif len(clean) > needed:
        clean = clean[:needed]

    est_tokens = estimate_tokens(t, turns)
    est_seconds = estimate_seconds(t, turns)
    return t, turns, clean, est_tokens, est_seconds


class _PrePlanQuestionSchema(BaseModel):
    id: str = Field(default="", description="Short identifier such as pre-1")
    question: str = Field(description="Concise scope-clarifying question")
    purpose: str = Field(default="", description="Why this fact changes the candidate list")


class _PlannerLLMOutput(BaseModel):
    needs_clarification: bool = Field(
        default=False,
        description="True ONLY if a critical scope fact (e.g., country/market) is missing.",
    )
    clarifying_questions: list[_PrePlanQuestionSchema] = Field(
        default_factory=list,
        description="1-3 concise scope questions when needs_clarification is true.",
    )
    num_trials: int = Field(default=1, description="Optimal number of trials, <= maxTrials")
    turns_per_trial: int = Field(
        default=2,
        description="Turns per counsel per trial, <= maxTurnsPerTrial",
    )
    candidates: list[str] = Field(
        default_factory=list,
        description="Distinct candidates of length num_trials + 1 when needs_clarification is false",
    )
    rationale: str = Field(
        default="",
        description="Brief 1-sentence reason for this tournament sizing or clarification request",
    )


async def run_planner(
    prompt: str,
    gemini_api_key: str,
    model: str = "gemini-3.5-flash-lite",
    max_trials: int = 5,
    max_turns_per_trial: int = 3,
    token_limit: int = 16000,
    extra_context: str = "",
    skip_clarification: bool = False,
) -> TrialPlan:
    """Run the 4th Agent (Trial Strategist) with strict structured output and hard clamping."""
    llm = ChatGoogleGenerativeAI(
        model=model,
        google_api_key=gemini_api_key,
        temperature=0.2,
    )

    can_ask = (not skip_clarification) and (not extra_context.strip())

    if can_ask:
        clarification_rule = (
            "0. PRE-PLAN SCOPE CHECK (DO THIS FIRST): Check whether a critical scope-defining "
            "fact is missing that would completely change WHICH candidates should compete — "
            "for example: country/market (for mutual funds, ETFs, stocks, taxes, laws, salaries, "
            "credit cards, banks, cars, phones, telecom, real estate), platform/OS, or core category/budget. "
            "NEVER silently assume the user is in the USA or any default country! "
            "If such a critical fact is missing, set needs_clarification=true and return 1-3 short, "
            "direct clarifying_questions (each with id, question, purpose), with candidates=[] and "
            "no guesses. Only ask about missing scope facts that change the candidate list — do NOT "
            "ask minor nuance questions here (counsels handle those mid-trial)."
        )
    else:
        clarification_rule = (
            "0. The user has already provided context or skipped clarification. "
            "You MUST set needs_clarification=false and select concrete candidates now."
        )

    system_prompt = (
        "You are the Trial Strategist (4th Agent) for AI-Courtroom, a King-of-the-Hill "
        "adversarial tournament engine.\n"
        "Analyze the user's decision prompt (and any provided user context) and propose the "
        "optimal tournament size within the user's hard limits.\n\n"
        "Hard Limits:\n"
        f"- maxTrials: {max_trials}\n"
        f"- maxTurnsPerTrial: {max_turns_per_trial} (turns per counsel per trial)\n"
        f"- tokenLimit: {token_limit}\n"
        "Formula: estimated_tokens = num_trials * ((2 * turns_per_trial * 350) + 450)\n\n"
        "Rules:\n"
        f"{clarification_rule}\n"
        "1. When needs_clarification is false, candidates MUST contain exactly (num_trials + 1) "
        "distinct, real, concrete options/candidates relevant to the prompt AND user context "
        "(e.g., Indian funds if India is specified, US funds if US is specified).\n"
        "2. If the prompt explicitly compares 2 items (A vs B), use num_trials=1 and candidates=[A, B].\n"
        "3. If the prompt is open-ended (e.g., 'best small-cap fund in India'), pick 3-5 strong, "
        "distinct local candidates within the limits.\n"
        "4. Never use fictional advocate names. Only list candidate names."
    )

    human_content = prompt
    if extra_context.strip():
        human_content = (
            f"Decision Prompt:\n{prompt}\n\n"
            f"User-Provided Context (MUST use to choose the right local/scoped candidates):\n"
            f"{extra_context.strip()}"
        )

    raw_num_trials = min(max_trials, 3)
    raw_turns = min(max_turns_per_trial, 2)
    raw_candidates: list[str] = []
    rationale = "Balanced tournament plan sized to your budget."

    try:
        parsed, _tokens, fallback = await invoke_structured_with_retry(
            llm,
            _PlannerLLMOutput,
            [("system", system_prompt), ("human", human_content)],
        )

        if parsed is not None:
            needs_clarify = parsed.needs_clarification
            raw_qs = [
                PrePlanQuestion(
                    id=q.id or f"pre-{idx + 1}",
                    question=extract_text(q.question),
                    purpose=extract_text(q.purpose),
                )
                for idx, q in enumerate(parsed.clarifying_questions[:3])
                if extract_text(q.question)
            ]
            raw_num_trials = parsed.num_trials
            raw_turns = parsed.turns_per_trial
            raw_candidates = list(parsed.candidates)
            rationale = extract_text(parsed.rationale) or rationale
        else:
            needs_clarify = bool(fallback.get("needs_clarification", False))
            raw_qs = []
            for idx, q in enumerate((fallback.get("clarifying_questions") or [])[:3]):
                if isinstance(q, dict) and extract_text(q.get("question", "")):
                    raw_qs.append(
                        PrePlanQuestion(
                            id=str(q.get("id") or f"pre-{idx + 1}"),
                            question=extract_text(q.get("question", "")),
                            purpose=extract_text(q.get("purpose", "")),
                        )
                    )
            raw_num_trials = int(fallback.get("num_trials", raw_num_trials))
            raw_turns = int(fallback.get("turns_per_trial", raw_turns))
            raw_candidates = list(fallback.get("candidates", []))
            rationale = extract_text(fallback.get("rationale", rationale)) or rationale

        if can_ask and needs_clarify and raw_qs:
            return TrialPlan(
                num_trials=0,
                turns_per_trial=0,
                candidates=[],
                estimated_tokens=0,
                estimated_seconds=0,
                rationale=rationale
                or "A couple of quick details are needed before picking candidates.",
                needs_clarification=True,
                clarifying_questions=raw_qs,
            )
    except Exception:
        if " vs " in prompt.lower() or " versus " in prompt.lower():
            raw_num_trials = 1
            parts = re.split(r"\b(?:vs\.?|versus)\b", prompt, maxsplit=1, flags=re.IGNORECASE)
            raw_candidates = [p.strip(" ?.!'\"")[:40] for p in parts if p.strip()]
            rationale = "Direct head-to-head comparison detected."
        else:
            raw_num_trials = min(max_trials, 2)
            raw_turns = min(max_turns_per_trial, 2)
            raw_candidates = ["Approach A", "Approach B", "Approach C"][: raw_num_trials + 1]
            rationale = "Default multi-candidate evaluation sized to your token limit."

    num_trials, turns_per_trial, candidates, est_tokens, est_seconds = clamp_plan(
        num_trials=raw_num_trials,
        turns_per_trial=raw_turns,
        candidates=raw_candidates,
        max_trials=max_trials,
        max_turns_per_trial=max_turns_per_trial,
        token_limit=token_limit,
    )

    return TrialPlan(
        num_trials=num_trials,
        turns_per_trial=turns_per_trial,
        candidates=candidates,
        estimated_tokens=est_tokens,
        estimated_seconds=est_seconds,
        rationale=rationale,
        needs_clarification=False,
        clarifying_questions=[],
    )
