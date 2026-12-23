"""
4th Agent — Trial Strategist / Planner.
Evaluates prompt complexity against user hard limits (maxTrials, maxTurnsPerTrial, tokenLimit)
and returns a clamped TrialPlan with distinct candidates and budget estimates.
"""
from __future__ import annotations

import json
import re
from typing import Any

from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, Field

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
    token_limit = max(1150, int(token_limit))  # Minimum for 1 trial, 1 turn

    t = max(1, min(int(num_trials), max_trials))
    turns = max(1, min(int(turns_per_trial), max_turns_per_trial))

    # Clamp turns first, then trials, until within token_limit
    while estimate_tokens(t, turns) > token_limit and turns > 1:
        turns -= 1
    while estimate_tokens(t, turns) > token_limit and t > 1:
        t -= 1

    # Deduplicate candidates while preserving order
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
        # Ensure we always have at least needed distinct candidates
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


class _PlannerLLMOutput(BaseModel):
    num_trials: int = Field(description="Optimal number of trials, <= maxTrials")
    turns_per_trial: int = Field(description="Turns per counsel per trial, <= maxTurnsPerTrial")
    candidates: list[str] = Field(description="Distinct candidates of length num_trials + 1")
    rationale: str = Field(
        default="",
        description="Brief 1-sentence reason for this tournament sizing",
    )


def _extract_text(content: Any) -> str:
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict) and item.get("text"):
                parts.append(str(item["text"]))
        return " ".join(p.strip() for p in parts if p and p.strip()).strip()
    if isinstance(content, dict) and content.get("text"):
        return str(content["text"]).strip()
    return str(content).strip() if content is not None else ""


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
    """
    Run the 4th Agent (Trial Strategist).
    Checks first for missing critical scope facts (e.g., country/market for mutual funds,
    taxes, laws, credit cards, cars, salaries) so candidates are never biased to the US.
    Clamps final plans strictly to user limits.
    """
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
        "1. Return strictly JSON with keys: needs_clarification, clarifying_questions, "
        "num_trials, turns_per_trial, candidates, rationale.\n"
        "2. When needs_clarification is false, candidates MUST contain exactly (num_trials + 1) "
        "distinct, real, concrete options/candidates relevant to the prompt AND user context "
        "(e.g., Indian funds if India is specified, US funds if US is specified).\n"
        "3. If the prompt explicitly compares 2 items (A vs B), use num_trials=1 and candidates=[A, B].\n"
        "4. If the prompt is open-ended (e.g., 'best small-cap fund in India'), pick 3-5 strong, "
        "distinct local candidates within the limits.\n"
        "5. Never use fictional advocate names. Only list candidate names."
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
        resp = await llm.ainvoke([
            ("system", system_prompt),
            ("human", human_content),
        ])
        text = _extract_text(resp.content)
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if match:
            data = json.loads(match.group(0))
            if can_ask and data.get("needs_clarification"):
                raw_qs = data.get("clarifying_questions", [])
                questions: list[PrePlanQuestion] = []
                for idx, q in enumerate(raw_qs[:3]):
                    if isinstance(q, dict):
                        q_text = _extract_text(q.get("question", ""))
                        if q_text:
                            questions.append(
                                PrePlanQuestion(
                                    id=str(q.get("id") or f"pre-{idx + 1}"),
                                    question=q_text,
                                    purpose=_extract_text(q.get("purpose", "")),
                                )
                            )
                    elif isinstance(q, str) and q.strip():
                        questions.append(
                            PrePlanQuestion(
                                id=f"pre-{idx + 1}",
                                question=q.strip(),
                                purpose="To choose relevant candidates for your situation.",
                            )
                        )
                if questions:
                    return TrialPlan(
                        num_trials=0,
                        turns_per_trial=0,
                        candidates=[],
                        estimated_tokens=0,
                        estimated_seconds=0,
                        rationale=_extract_text(data.get("rationale", ""))
                        or "A couple of quick details are needed before picking candidates.",
                        needs_clarification=True,
                        clarifying_questions=questions,
                    )

            raw_num_trials = int(data.get("num_trials", raw_num_trials))
            raw_turns = int(data.get("turns_per_trial", raw_turns))
            raw_candidates = list(data.get("candidates", []))
            rationale = str(data.get("rationale", rationale)).strip()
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