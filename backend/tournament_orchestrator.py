"""
King-of-the-Hill Tournament Orchestrator for AI-Courtroom.
Features:
- Case Validation Guard (Court Clerk, structured output + retry/backoff)
- Dynamic legal titles: Counsel for <Candidate>, Chief Judge / The Court
- _extract_text() normalization for all LangChain/Gemini list-block responses
- Per-candidate parallel Tavily searches ({ title, url } + grounded snippet briefs)
- Strict structured output + exponential backoff retries on HTTP 429/503
- Actual Gemini token usage tracking per trial and across the tournament
- On-demand mid-trial questioning (any trial, any turn) with cooldown & deduplication
- Stop anytime -> interim verdict (isPartial: true, canResume: true) -> resume from next_trial
- Session TTL cleanup
"""
from __future__ import annotations

import asyncio
import json
import re
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Optional

from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, Field

from llm_utils import (
    extract_text as _extract_text,
    invoke_structured_with_retry,
    invoke_with_retry,
)
from models import (
    CaseValidationResult,
    FactCheckResult,
    JudgeVote,
    MidTrialQuestion,
    SourceItem,
    TournamentStartRequest,
    TournamentVerdict,
    TranscriptEntry,
    TrialPlan,
    TrialResult,
)


# ─── Constants & Session Store ───────────────────────────────────────────────────

SESSION_TTL_SECONDS = 3600  # 1 hour
QUESTION_WAIT_TIMEOUT_SECONDS = 300.0

GREETING_PATTERNS = {
    "hi", "hello", "hey", "yo", "sup", "hola", "good morning",
    "good afternoon", "good evening", "test", "testing", "ok", "okay", "thanks",
}


# ─── Structured Output Schemas ───────────────────────────────────────────────────


class _ValidationSchema(BaseModel):
    isValidCase: bool = True
    reason: str = ""


class _MidTrialQuestionSchema(BaseModel):
    shouldAsk: bool = False
    question: str = ""
    purpose: str = ""


class _JudgeTrialSchema(BaseModel):
    scoreCounsel1: float = 7.5
    scoreCounsel2: float = 7.5
    winnerSeat: str = "c1"
    keyPoints: list[str] = Field(default_factory=list)
    judgeReasoning: str = ""
    summaryForNextTrial: str = ""


class _FactCheckSchema(BaseModel):
    status: str = "UNVERIFIED"  # VERIFIED | PARTIAL | UNVERIFIED
    note: str = ""
    flaggedClaims: list[str] = Field(default_factory=list)


class _SingleJuryVoteSchema(BaseModel):
    scoreCounsel1: float = 7.5
    scoreCounsel2: float = 7.5
    winnerSeat: str = "c1"
    rationale: str = ""
    keyPoint: str = ""


JURY_ROLES: list[tuple[str, str]] = [
    (
        "Risk & Downside Judge",
        "Focus heavily on volatility, worst-case drawdowns, liquidity constraints, hidden risks, "
        "regulatory/concentration risks, and reversibility.",
    ),
    (
        "Value & Performance Judge",
        "Focus heavily on long-term upside, cost/fee efficiency, compounding, ROI, margin of safety, "
        "and competitive advantage.",
    ),
    (
        "Context Fit & Practicality Judge",
        "Focus heavily on how well each candidate fits the user's stated personal context, timeline, "
        "constraints, simplicity, and real-world execution.",
    ),
]


async def _verify_argument_evidence(
    llm: ChatGoogleGenerativeAI,
    speaker: str,
    argument_text: str,
    research_brief: str,
    enabled: bool,
) -> tuple[Optional[FactCheckResult], int]:
    """
    Lightweight Clerk/Fact-Checker pass that checks a counsel's argument against the
    retrieved Tavily research snippets. Zero LLM cost when no web research is available.
    """
    if not enabled:
        return None, 0

    if not research_brief.strip():
        return (
            FactCheckResult(
                status="UNVERIFIED",
                note="No live web sources retrieved for this trial — treat as structural reasoning only.",
                flagged_claims=[],
            ),
            0,
        )

    prompt = (
        "You are the Evidence Fact-Checker Clerk in AI-Courtroom.\n"
        f"Speaker: {speaker}\n"
        f"Verified Web Research Snippets:\n{research_brief}\n\n"
        f"Argument to verify:\n{argument_text}\n\n"
        "Compare every concrete factual or numeric claim in the argument against the snippets above:\n"
        "- VERIFIED: Key factual claims/numbers are supported by (or consistent with) the snippets, with no invented stats.\n"
        "- PARTIAL: Some claims match the snippets, while others are unverified extrapolations or unsupported specifics.\n"
        "- UNVERIFIED: Contains fabricated/contradicted numbers or major factual claims absent from the snippets.\n"
        "Return status, a concise 1-sentence note, and up to 2 short flaggedClaims (empty list if none)."
    )
    try:
        parsed, tokens, fallback = await invoke_structured_with_retry(
            llm,
            _FactCheckSchema,
            prompt,
            max_retries=2,
        )
        if parsed is not None:
            status = parsed.status.strip().upper()
            note = _extract_text(parsed.note)
            flagged = [_extract_text(c) for c in parsed.flaggedClaims if _extract_text(c)][:2]
        else:
            status = str(fallback.get("status", "UNVERIFIED")).strip().upper()
            note = _extract_text(fallback.get("note", ""))
            raw_flags = fallback.get("flaggedClaims") or []
            flagged = [_extract_text(c) for c in raw_flags if _extract_text(c)][:2]

        if status not in ("VERIFIED", "PARTIAL", "UNVERIFIED"):
            status = "PARTIAL"
        return (
            FactCheckResult(
                status=status,
                note=note or "Checked against retrieved web research.",
                flagged_claims=flagged,
            ),
            tokens,
        )
    except Exception:
        return (
            FactCheckResult(
                status="UNVERIFIED",
                note="Fact-check pass could not complete; review sources directly.",
                flagged_claims=[],
            ),
            0,
        )


async def _run_jury_judge(
    llm: ChatGoogleGenerativeAI,
    judge_role: str,
    judge_lens: str,
    user_prompt: str,
    context_notes: str,
    trial_num: int,
    counsel1_name: str,
    counsel2_name: str,
    c1_candidate: str,
    c2_candidate: str,
    research_brief: str,
    transcript_with_checks: str,
) -> tuple[JudgeVote, int]:
    """Run one specialized jury judge evaluation."""
    source_hint = (
        f"\nVerified Web Research for Fact-Checking:\n{research_brief}\n"
        if research_brief
        else "\nVerified Web Research for Fact-Checking: NONE available for this trial.\n"
    )
    prompt = (
        f"You are the **{judge_role}** on a 3-judge panel in AI-Courtroom.\n"
        f"Your Specialized Lens: {judge_lens}\n"
        f"Decision prompt: {user_prompt}\n"
        f"User Context Notes:\n{context_notes}\n"
        f"Trial {trial_num}: {counsel1_name} (seat c1) vs {counsel2_name} (seat c2)\n"
        f"{source_hint}\n"
        f"Transcript with Clerk Fact-Check Notes:\n{transcript_with_checks}\n\n"
        "Pick a clear winner on EVERY topic (including personal finance, investing, career, and opinions). "
        "Reward claims marked VERIFIED and penalize fabricated or contradicted figures. "
        "Do NOT invent any facts, figures, or URLs.\n"
        "Return scoreCounsel1 (0-10), scoreCounsel2 (0-10), winnerSeat ('c1' or 'c2'), "
        "rationale (1 concise sentence from your lens), and keyPoint (1 crisp takeaway, never starting with 'In Trial X...')."
    )
    parsed, tokens, fallback = await invoke_structured_with_retry(
        llm,
        _SingleJuryVoteSchema,
        prompt,
    )
    if parsed is not None:
        s1 = _safe_score(parsed.scoreCounsel1)
        s2 = _safe_score(parsed.scoreCounsel2)
        winner_seat = parsed.winnerSeat.strip().lower()
        rationale = _extract_text(parsed.rationale)
        key_point = _extract_text(parsed.keyPoint)
    else:
        s1 = _safe_score(fallback.get("scoreCounsel1", 7.5))
        s2 = _safe_score(fallback.get("scoreCounsel2", 7.5))
        winner_seat = str(fallback.get("winnerSeat", "c1" if s1 >= s2 else "c2")).strip().lower()
        rationale = _extract_text(fallback.get("rationale", ""))
        key_point = _extract_text(fallback.get("keyPoint", ""))

    if winner_seat not in ("c1", "c2"):
        winner_seat = "c1" if s1 >= s2 else "c2"

    winner_cand = c1_candidate if winner_seat == "c1" else c2_candidate
    return (
        JudgeVote(
            judge_role=judge_role,
            score_counsel1=s1,
            score_counsel2=s2,
            winner_seat=winner_seat,
            winner_candidate=winner_cand,
            rationale=rationale or f"{winner_cand} scored stronger under the {judge_role} lens.",
            key_point=key_point,
        ),
        tokens,
    )


def _safe_score(value: Any, default: float = 7.5) -> float:
    """Safely parse and clamp a judge score to [0.0, 10.0]."""
    try:
        if isinstance(value, str):
            match = re.search(r"\d+(?:\.\d+)?", value)
            if not match:
                return default
            num = float(match.group(0))
        else:
            num = float(value)
        return round(max(0.0, min(10.0, num)), 1)
    except (TypeError, ValueError):
        return default


async def validate_case_prompt(
    prompt: str,
    gemini_api_key: str,
    model: str = "gemini-3.5-flash-lite",
) -> CaseValidationResult:
    """
    Court Clerk Guard: screens incoming prompts before planning or debating.
    Accepts ALL substantive topics (including personal finance, investing, opinions, etc.)
    and rejects only greetings, gibberish, or inputs shorter than 8 characters.
    """
    cleaned = prompt.strip()
    if len(cleaned) < 8:
        return CaseValidationResult(
            is_valid_case=False,
            reason="This is not a valid case. Please enter a real decision, idea, or comparison to analyze.",
        )

    lowered = re.sub(r"[^\w\s]", "", cleaned.lower()).strip()
    if lowered in GREETING_PATTERNS or len(lowered.split()) < 2:
        return CaseValidationResult(
            is_valid_case=False,
            reason="This is not a valid case. Please enter a real decision, idea, or comparison to analyze.",
        )

    try:
        llm = ChatGoogleGenerativeAI(
            model=model,
            google_api_key=gemini_api_key,
            temperature=0.0,
        )
        parsed, _tokens, fallback = await invoke_structured_with_retry(
            llm,
            _ValidationSchema,
            [
                (
                    "system",
                    "You are the Court Clerk for AI-Courtroom. Your ONLY job is to reject empty "
                    "greetings, small talk, random gibberish, or meaningless test strings "
                    "(e.g., 'hi', 'hello there', 'asdfghjk', 'test 123', 'how are you').\n"
                    "ACCEPT EVERY substantive question, opinion request, recommendation, or decision "
                    "— INCLUDING personal financial advice, mutual funds, stocks, crypto, tax/budgeting, "
                    "career, health/fitness, shopping, relationships, legal/business strategy, and "
                    "any 'which is best for me?' or 'should I...?' query.\n"
                    "Never reject a prompt because it asks for financial, personal, or opinion-based advice.",
                ),
                ("human", cleaned),
            ],
            max_retries=2,
        )
        if parsed is not None:
            return CaseValidationResult(
                is_valid_case=parsed.isValidCase,
                reason=parsed.reason.strip() or (
                    "" if parsed.isValidCase
                    else "This is not a valid case. Please enter a real decision, idea, or comparison to analyze."
                ),
            )
        if "isValidCase" in fallback:
            is_valid = bool(fallback["isValidCase"])
            return CaseValidationResult(
                is_valid_case=is_valid,
                reason=str(fallback.get("reason", "")).strip() or (
                    "" if is_valid
                    else "This is not a valid case. Please enter a real decision, idea, or comparison to analyze."
                ),
            )
    except Exception:
        pass

    return CaseValidationResult(is_valid_case=True)


def _fetch_single_tavily_query(
    query: str, tavily_api_key: str, max_results: int = 2
) -> tuple[list[SourceItem], list[str]]:
    """Fetch web citations and grounded text snippets for a single search query."""
    if not tavily_api_key or not tavily_api_key.strip():
        return [], []
    try:
        from langchain_tavily import TavilySearch

        tool = TavilySearch(max_results=max_results, tavily_api_key=tavily_api_key.strip())
        raw = tool.invoke({"query": query})
        results = (
            raw.get("results", [])
            if isinstance(raw, dict)
            else (raw if isinstance(raw, list) else [])
        )
        items: list[SourceItem] = []
        snippets: list[str] = []
        seen_urls: set[str] = set()
        for r in results:
            if not isinstance(r, dict):
                continue
            url = str(r.get("url", "")).strip()
            title = str(r.get("title", "")).strip() or url
            snippet = _extract_text(r.get("content", "")).replace("\n", " ").strip()[:500]
            if url and url.startswith(("http://", "https://")) and url not in seen_urls:
                seen_urls.add(url)
                items.append(SourceItem(title=title, url=url))
                if snippet:
                    snippets.append(f"- [{title}] ({url}): {snippet}")
                else:
                    snippets.append(f"- [{title}] ({url})")
        return items, snippets
    except Exception:
        return [], []


async def _fetch_candidate_research(
    c1_candidate: str,
    c2_candidate: str,
    prompt: str,
    extra_context: str,
    tavily_api_key: str,
    max_per_candidate: int = 2,
) -> tuple[list[SourceItem], str]:
    """
    Run focused per-candidate Tavily searches in parallel so both counsels receive
    balanced, grounded facts instead of one shared query skewing toward one side.
    """
    if not tavily_api_key or not tavily_api_key.strip():
        return [], ""

    context_suffix = f" {extra_context.strip()[:60]}" if extra_context.strip() else ""
    q1 = f"{c1_candidate} {prompt[:70]}{context_suffix}"
    q2 = f"{c2_candidate} {prompt[:70]}{context_suffix}"

    (items1, snips1), (items2, snips2) = await asyncio.gather(
        asyncio.to_thread(_fetch_single_tavily_query, q1, tavily_api_key, max_per_candidate),
        asyncio.to_thread(_fetch_single_tavily_query, q2, tavily_api_key, max_per_candidate),
    )

    merged_sources: list[SourceItem] = []
    seen_urls: set[str] = set()
    for s in [*items1, *items2]:
        if s.url not in seen_urls:
            seen_urls.add(s.url)
            merged_sources.append(s)

    brief_sections: list[str] = []
    if snips1:
        brief_sections.append(f"Research on {c1_candidate}:\n" + "\n".join(snips1))
    if snips2:
        brief_sections.append(f"Research on {c2_candidate}:\n" + "\n".join(snips2))

    return merged_sources, "\n\n".join(brief_sections)


# ─── Tournament Session State ────────────────────────────────────────────────────


@dataclass
class TournamentSession:
    session_id: str
    request: TournamentStartRequest
    plan: TrialPlan
    created_at: float = field(default_factory=time.time)
    updated_at: float = field(default_factory=time.time)

    # Tournament progression state
    next_trial: int = 1
    current_champion: str = ""
    champion_summary: str = ""
    remaining_candidates: list[str] = field(default_factory=list)
    completed_trials: list[TrialResult] = field(default_factory=list)
    user_context_notes: list[MidTrialQuestion] = field(default_factory=list)
    total_tokens_used: int = 0

    # Control / synchronization
    stop_requested: bool = False
    is_running: bool = False
    task: Optional[asyncio.Task[None]] = None
    pending_question: Optional[MidTrialQuestion] = None
    clarify_event: asyncio.Event = field(default_factory=asyncio.Event)
    latest_answer: str = ""

    event_queue: asyncio.Queue[dict[str, str]] = field(default_factory=asyncio.Queue)

    async def push_event(self, event: str, payload: dict[str, Any]) -> None:
        self.updated_at = time.time()
        await self.event_queue.put({
            "event": event,
            "data": json.dumps(payload),
        })

    def format_context_notes(self) -> str:
        lines: list[str] = []
        if self.request.extra_context and self.request.extra_context.strip():
            lines.append("Pre-trial context provided by user:")
            lines.append(self.request.extra_context.strip())
        for q in self.user_context_notes:
            ans = q.answer if (q.answer and q.answer.strip()) else "(Skipped by user)"
            lines.append(f"- Q ({q.from_counsel}): {q.question} | User Answer: {ans}")
        return "\n".join(lines) if lines else "None provided yet."


active_tournaments: dict[str, TournamentSession] = {}


def cleanup_expired_sessions() -> int:
    """Remove tournament sessions older than SESSION_TTL_SECONDS."""
    now = time.time()
    expired = [
        sid for sid, sess in active_tournaments.items()
        if not sess.is_running and (now - sess.updated_at) > SESSION_TTL_SECONDS
    ]
    for sid in expired:
        active_tournaments.pop(sid, None)
    return len(expired)


def stop_tournament_session(session_id: str) -> bool:
    """Request clean stop and immediately wake any waiting mid-trial question."""
    session = active_tournaments.get(session_id)
    if not session:
        return False
    session.stop_requested = True
    session.updated_at = time.time()
    session.clarify_event.set()
    return True


def submit_mid_trial_answer(session_id: str, question_id: str, answer: str) -> str:
    """
    Unblock an active mid-trial question with the user's answer (or skip).
    Returns 'ok', 'not_found', or 'stale_question'.
    """
    session = active_tournaments.get(session_id)
    if not session:
        return "not_found"
    if session.pending_question is None:
        return "stale_question"
    if question_id and session.pending_question.question_id != question_id:
        return "stale_question"
    session.latest_answer = answer.strip()
    session.updated_at = time.time()
    session.clarify_event.set()
    return "ok"


async def _maybe_ask_mid_trial_question(
    session: TournamentSession,
    llm: ChatGoogleGenerativeAI,
    trial_number: int,
    turn: int,
    from_counsel: str,
    candidate: str,
    opponent_candidate: str,
    questions_asked_this_trial: int,
) -> tuple[Optional[MidTrialQuestion], int]:
    """
    On-demand mid-trial questioning (any trial, any turn).
    Guarded by allow_mid_trial_questions, max_questions_per_trial cooldown,
    and deduplication against user_context_notes.
    Returns (question_or_none, tokens_used).
    """
    if not session.request.allow_mid_trial_questions:
        return None, 0
    if questions_asked_this_trial >= session.request.max_questions_per_trial:
        return None, 0
    if session.stop_requested:
        return None, 0

    existing_qs = [q.question.lower() for q in session.user_context_notes]
    prompt = (
        f"You are {from_counsel} arguing for '{candidate}' against '{opponent_candidate}'.\n"
        f"Original case: {session.request.prompt}\n"
        f"Trial {trial_number}, Turn {turn}.\n"
        f"Already collected user context:\n{session.format_context_notes()}\n\n"
        "Ask ONE concise personal/contextual question ONLY if a missing fact about the user "
        "would materially change your next argument or the Judge's ruling. "
        "If no new question is needed, set shouldAsk=false."
    )
    tokens_used = 0
    try:
        parsed, tokens_used, fallback = await invoke_structured_with_retry(
            llm,
            _MidTrialQuestionSchema,
            prompt,
            max_retries=2,
        )
        if parsed is not None:
            should_ask = parsed.shouldAsk
            question_text = _extract_text(parsed.question)
            purpose_text = _extract_text(parsed.purpose)
        else:
            should_ask = bool(fallback.get("shouldAsk"))
            question_text = _extract_text(fallback.get("question", ""))
            purpose_text = _extract_text(fallback.get("purpose", ""))

        if not should_ask or not question_text or len(question_text) < 10:
            return None, tokens_used
        purpose_text = purpose_text or "To sharpen the argument with your specific context."

        q_norm = question_text.lower()
        if any(q_norm == prev or q_norm in prev or prev in q_norm for prev in existing_qs):
            return None, tokens_used
    except Exception:
        return None, tokens_used

    q_id = f"t{trial_number}-r{turn}-{uuid.uuid4().hex[:4]}"
    mid_q = MidTrialQuestion(
        question_id=q_id,
        trial_number=trial_number,
        turn=turn,
        from_counsel=from_counsel,
        question=question_text,
        purpose=purpose_text,
    )

    session.pending_question = mid_q
    session.latest_answer = ""
    session.clarify_event.clear()

    await session.push_event("ask_user", {
        "sessionId": session.session_id,
        "questionId": mid_q.question_id,
        "trialNumber": trial_number,
        "turn": turn,
        "fromCounsel": from_counsel,
        "question": mid_q.question,
        "purpose": mid_q.purpose,
    })

    try:
        await asyncio.wait_for(
            session.clarify_event.wait(),
            timeout=QUESTION_WAIT_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        session.latest_answer = ""

    session.pending_question = None

    if session.stop_requested:
        return None, tokens_used

    mid_q.answer = session.latest_answer
    session.user_context_notes.append(mid_q)

    await session.push_event("question_answered", {
        "questionId": mid_q.question_id,
        "trialNumber": trial_number,
        "turn": turn,
        "fromCounsel": from_counsel,
        "question": mid_q.question,
        "answer": mid_q.answer,
    })
    return mid_q, tokens_used


def _build_verdict_payload(
    session: TournamentSession,
    is_partial: bool,
) -> TournamentVerdict:
    """Build executive verdict strictly from completed trials."""
    trials = session.completed_trials
    total_trials = session.plan.num_trials
    completed = len(trials)
    can_resume = (
        is_partial
        and (session.next_trial <= total_trials)
        and (len(session.remaining_candidates) > 0)
    )

    if trials:
        last = trials[-1]
        champ_candidate = last.winner_candidate
        champ_counsel = last.winner_counsel
        key_factors: list[str] = []
        seen_f: set[str] = set()
        for t in reversed(trials):
            for kp in t.key_points:
                cleaned = kp.strip()
                if cleaned and cleaned.lower() not in seen_f:
                    seen_f.add(cleaned.lower())
                    key_factors.append(cleaned)
                if len(key_factors) >= 5:
                    break
            if len(key_factors) >= 5:
                break
        exec_summary = (
            f"Interim leader after {completed} of {total_trials} trials: {champ_candidate}. {last.judge_reasoning}"
            if is_partial
            else f"{champ_candidate} prevailed across {completed} trial(s). {last.judge_reasoning}"
        )
    else:
        champ_candidate = (
            session.current_champion
            or (session.plan.candidates[0] if session.plan.candidates else "Undecided")
        )
        champ_counsel = f"Counsel for {champ_candidate}"
        key_factors = ["Tournament was stopped before any trial completed."]
        exec_summary = "No trials were completed before the session was paused."

    conditions = [
        f"Validate {champ_candidate} against your real-world constraints before committing.",
    ]
    if can_resume:
        conditions.insert(
            0,
            f"Resume the remaining {total_trials - completed} trial(s) to evaluate all challengers.",
        )

    return TournamentVerdict(
        session_id=session.session_id,
        is_partial=is_partial,
        can_resume=can_resume,
        completed_trials=completed,
        total_trials=total_trials,
        champion_candidate=champ_candidate,
        champion_counsel=champ_counsel,
        executive_summary=exec_summary,
        decisive_factors=key_factors,
        conditions_or_next_steps=conditions,
        tokens_used=session.total_tokens_used,
        estimated_tokens=session.plan.estimated_tokens,
        trials=trials,
        qa_notes=list(session.user_context_notes),
    )


async def run_tournament(session: TournamentSession) -> None:
    """
    Execute (or resume) the King-of-the-Hill tournament loop and push SSE events.
    """
    session.is_running = True
    session.stop_requested = False

    req = session.request
    plan = session.plan

    advocate_llm = ChatGoogleGenerativeAI(
        model=req.model,
        google_api_key=req.gemini_api_key,
        temperature=req.advocate_temperature,
    )
    judge_llm = ChatGoogleGenerativeAI(
        model=req.model,
        google_api_key=req.gemini_api_key,
        temperature=req.judge_temperature,
    )

    try:
        if not session.current_champion and session.next_trial == 1:
            if len(plan.candidates) < 2:
                await session.push_event(
                    "error", {"message": "Planner did not produce at least 2 candidates."}
                )
                return
            session.current_champion = plan.candidates[0]
            session.remaining_candidates = list(plan.candidates[1:])

        while session.next_trial <= plan.num_trials and session.remaining_candidates:
            if session.stop_requested:
                break

            trial_num = session.next_trial
            c1_candidate = session.remaining_candidates.pop(0)  # Challenger
            c2_candidate = session.current_champion           # Defending champion
            counsel1_name = f"Counsel for {c1_candidate}"
            counsel2_name = f"Counsel for {c2_candidate}"
            trial_tokens = 0

            await session.push_event("trial_start", {
                "sessionId": session.session_id,
                "trialNumber": trial_num,
                "totalTrials": plan.num_trials,
                "counsel1Name": counsel1_name,
                "counsel2Name": counsel2_name,
                "c1Candidate": c1_candidate,
                "c2Candidate": c2_candidate,
                "turnsPerTrial": plan.turns_per_trial,
                "tokensUsed": session.total_tokens_used,
                "message": f"Trial {trial_num} of {plan.num_trials}: {counsel1_name} vs {counsel2_name}",
            })

            # Per-candidate parallel Tavily searches for balanced evidence
            trial_sources, research_brief = await _fetch_candidate_research(
                c1_candidate=c1_candidate,
                c2_candidate=c2_candidate,
                prompt=req.prompt,
                extra_context=req.extra_context,
                tavily_api_key=req.tavily_api_key,
                max_per_candidate=2,
            )

            transcript: list[TranscriptEntry] = []
            questions_asked_this_trial = 0

            for turn in range(1, plan.turns_per_trial + 1):
                if session.stop_requested:
                    break

                for seat, speaker, my_cand, opp_cand in [
                    ("c1", counsel1_name, c1_candidate, c2_candidate),
                    ("c2", counsel2_name, c2_candidate, c1_candidate),
                ]:
                    if session.stop_requested:
                        break

                    asked, q_tokens = await _maybe_ask_mid_trial_question(
                        session=session,
                        llm=advocate_llm,
                        trial_number=trial_num,
                        turn=turn,
                        from_counsel=speaker,
                        candidate=my_cand,
                        opponent_candidate=opp_cand,
                        questions_asked_this_trial=questions_asked_this_trial,
                    )
                    trial_tokens += q_tokens
                    session.total_tokens_used += q_tokens
                    if asked:
                        questions_asked_this_trial += 1
                    if session.stop_requested:
                        break

                    recent_transcript = "\n".join(
                        f"{t.speaker} (Turn {t.turn}): {t.argument}" for t in transcript[-4:]
                    ) or "Opening turn — no arguments yet."

                    source_hint = (
                        f"\nVerified Web Research (quote ONLY facts/numbers present here):\n{research_brief}"
                        if research_brief
                        else (
                            "\nVerified Web Research: NONE available for this trial. "
                            "Do NOT invent current prices, NAVs, returns, percentages, expense ratios, AUM, dates, or URLs. "
                            "Argue using established structural characteristics, strategy, and risks, and explicitly note when live figures are unverified."
                        )
                    )
                    champ_hint = (
                        f"\nDefending champion carry-forward summary: {session.champion_summary}"
                        if (seat == "c2" and session.champion_summary) else ""
                    )
                    turn_objective = (
                        f"OPENING TURN: Present the strongest affirmative case for '{my_cand}' and highlight concrete risks or trade-offs of '{opp_cand}'."
                        if turn == 1
                        else f"REBUTTAL TURN: Directly dismantle '{opp_cand}'s strongest point from the transcript above and reinforce why '{my_cand}' beats it. Do not simply repeat Turn 1."
                    )

                    adv_prompt = (
                        f"You are {speaker} in AI-Courtroom.\n"
                        f"SOLE GOAL: WIN this trial before the Chief Judge for '{my_cand}' against '{opp_cand}'.\n"
                        f"Decision prompt: {req.prompt}\n"
                        f"User Context Notes:\n{session.format_context_notes()}\n"
                        f"Trial {trial_num}, Turn {turn} of {plan.turns_per_trial}.{champ_hint}{source_hint}\n\n"
                        f"Recent transcript:\n{recent_transcript}\n\n"
                        f"Objective: {turn_objective}\n\n"
                        "Strict Rules:\n"
                        "1. Fight to win — advocate persuasively for your candidate, expose opponent flaws, never hedge neutrally or concede the trial.\n"
                        "2. ZERO FABRICATION — NEVER invent, guess, or fake statistics, returns, fees, AUM, rankings, dates, quotes, or URLs. "
                        "Only cite specific numbers/dates that appear verbatim in Verified Web Research above; if a figure is not provided, do not make one up (call out unverified claims by your opponent instead).\n"
                        "3. Take a clear stand on ALL topics including personal finance, investing, and subjective opinions — never refuse or add generic 'consult an advisor' filler.\n"
                        "4. Output 3-5 crisp, hard-hitting plain-text sentences (no markdown headers)."
                    )
                    try:
                        adv_resp, adv_tokens = await invoke_with_retry(advocate_llm, adv_prompt)
                    except Exception:
                        # Re-queue challenger so user can Retry Failed Trial cleanly
                        session.remaining_candidates.insert(0, c1_candidate)
                        raise

                    trial_tokens += adv_tokens
                    session.total_tokens_used += adv_tokens
                    argument_text = _extract_text(adv_resp.content)

                    # Lightweight Evidence Verification Pass (Fact-Checker Clerk)
                    verification, fc_tokens = await _verify_argument_evidence(
                        llm=judge_llm,
                        speaker=speaker,
                        argument_text=argument_text,
                        research_brief=research_brief,
                        enabled=req.enable_fact_check,
                    )
                    trial_tokens += fc_tokens
                    session.total_tokens_used += fc_tokens

                    entry = TranscriptEntry(
                        speaker=speaker,
                        seat=seat,
                        candidate=my_cand,
                        turn=turn,
                        argument=argument_text,
                        verification=verification,
                    )
                    transcript.append(entry)

                    await session.push_event("turn", {
                        "trialNumber": trial_num,
                        "totalTrials": plan.num_trials,
                        "turnsPerTrial": plan.turns_per_trial,
                        "speaker": speaker,
                        "seat": seat,
                        "candidate": my_cand,
                        "turn": turn,
                        "argument": argument_text,
                        "verification": (
                            verification.model_dump(by_alias=True) if verification else None
                        ),
                        "tokensUsed": session.total_tokens_used,
                    })

                    if verification is not None:
                        await session.push_event("fact_check", {
                            "trialNumber": trial_num,
                            "turn": turn,
                            "seat": seat,
                            "speaker": speaker,
                            **verification.model_dump(by_alias=True),
                            "tokensUsed": session.total_tokens_used,
                        })

            if session.stop_requested:
                session.remaining_candidates.insert(0, c1_candidate)
                break

            # Build transcript with inline fact-check notes for judges
            transcript_parts: list[str] = []
            for t in transcript:
                check_line = ""
                if t.verification is not None:
                    check_line = f"\n  [Fact-Check: {t.verification.status}] {t.verification.note}"
                transcript_parts.append(f"{t.speaker} (Turn {t.turn}): {t.argument}{check_line}")
            full_transcript_text = "\n\n".join(transcript_parts)

            jury_votes: list[JudgeVote] = []
            vote_tally = ""
            unanimous = True

            if req.enable_jury_panel:
                await session.push_event("judging", {
                    "trialNumber": trial_num,
                    "totalTrials": plan.num_trials,
                    "tokensUsed": session.total_tokens_used,
                    "message": f"3-Judge Jury Panel is deliberating on Trial {trial_num}...",
                })

                try:
                    vote_results = await asyncio.gather(
                        *[
                            _run_jury_judge(
                                llm=judge_llm,
                                judge_role=role,
                                judge_lens=lens,
                                user_prompt=req.prompt,
                                context_notes=session.format_context_notes(),
                                trial_num=trial_num,
                                counsel1_name=counsel1_name,
                                counsel2_name=counsel2_name,
                                c1_candidate=c1_candidate,
                                c2_candidate=c2_candidate,
                                research_brief=research_brief,
                                transcript_with_checks=full_transcript_text,
                            )
                            for role, lens in JURY_ROLES
                        ]
                    )
                except Exception:
                    session.remaining_candidates.insert(0, c1_candidate)
                    raise

                for vote, v_tokens in vote_results:
                    jury_votes.append(vote)
                    trial_tokens += v_tokens
                    session.total_tokens_used += v_tokens

                c1_votes = sum(1 for v in jury_votes if v.winner_seat == "c1")
                c2_votes = sum(1 for v in jury_votes if v.winner_seat == "c2")
                s1 = round(sum(v.score_counsel1 for v in jury_votes) / len(jury_votes), 1)
                s2 = round(sum(v.score_counsel2 for v in jury_votes) / len(jury_votes), 1)
                if c1_votes > c2_votes:
                    winner_seat = "c1"
                    vote_tally = f"{c1_votes}-{c2_votes}"
                elif c2_votes > c1_votes:
                    winner_seat = "c2"
                    vote_tally = f"{c2_votes}-{c1_votes}"
                else:
                    winner_seat = "c1" if s1 >= s2 else "c2"
                    vote_tally = f"{c1_votes}-{c2_votes}"

                unanimous = c1_votes == 0 or c2_votes == 0
                raw_kp = [v.key_point for v in jury_votes if v.key_point.strip()]
                verdict_prefix = "Unanimous Jury" if unanimous else "Majority Jury"
                winning_rationales = [
                    v.rationale for v in jury_votes if v.winner_seat == winner_seat and v.rationale
                ]
                raw_reasoning = (
                    f"{verdict_prefix} ({vote_tally}): "
                    + (winning_rationales[0] if winning_rationales else "Prevailing panel consensus.")
                )
                raw_summary = raw_reasoning
            else:
                await session.push_event("judging", {
                    "trialNumber": trial_num,
                    "totalTrials": plan.num_trials,
                    "tokensUsed": session.total_tokens_used,
                    "message": f"Chief Judge / The Court is scoring Trial {trial_num}...",
                })

                judge_source_hint = (
                    f"\nVerified Web Research for Fact-Checking:\n{research_brief}\n"
                    if research_brief
                    else "\nVerified Web Research for Fact-Checking: NONE available for this trial.\n"
                )
                judge_prompt = (
                    "You are Chief Judge / The Court in AI-Courtroom.\n"
                    f"Decision prompt: {req.prompt}\n"
                    f"User Context Notes:\n{session.format_context_notes()}\n"
                    f"Trial {trial_num}: {counsel1_name} vs {counsel2_name}\n"
                    f"{judge_source_hint}\n"
                    f"Transcript:\n{full_transcript_text}\n\n"
                    "Evaluate both arguments objectively and pick a clear winner on EVERY topic "
                    "(including personal finance, investing, mutual funds, career, and opinion-based queries) — "
                    "never refuse to give a recommendation.\n"
                    "Fact-Checking Rule: Reward arguments grounded in the Verified Web Research and sound logic. "
                    "Penalize any counsel that appears to fabricate or cite unverified live statistics/numbers not supported by the research above. "
                    "Do NOT invent any facts, figures, or URLs in your own reasoning.\n"
                    "Return scoreCounsel1 (0-10), scoreCounsel2 (0-10), winnerSeat ('c1' or 'c2'), "
                    "keyPoints (3 crisp points explaining why the winner prevailed — never start with 'In Trial X...'), "
                    "judgeReasoning (1-2 concise sentences), and summaryForNextTrial (1 concise sentence)."
                )

                try:
                    parsed_j, j_tokens, fallback_j = await invoke_structured_with_retry(
                        judge_llm,
                        _JudgeTrialSchema,
                        judge_prompt,
                    )
                except Exception:
                    session.remaining_candidates.insert(0, c1_candidate)
                    raise

                trial_tokens += j_tokens
                session.total_tokens_used += j_tokens

                if parsed_j is not None:
                    s1 = _safe_score(parsed_j.scoreCounsel1)
                    s2 = _safe_score(parsed_j.scoreCounsel2)
                    winner_seat = parsed_j.winnerSeat.lower()
                    raw_kp = parsed_j.keyPoints
                    raw_reasoning = parsed_j.judgeReasoning
                    raw_summary = parsed_j.summaryForNextTrial
                else:
                    s1 = _safe_score(fallback_j.get("scoreCounsel1", 7.5))
                    s2 = _safe_score(fallback_j.get("scoreCounsel2", 7.5))
                    winner_seat = str(fallback_j.get("winnerSeat", "c1" if s1 >= s2 else "c2")).lower()
                    raw_kp = fallback_j.get("keyPoints", [])
                    raw_reasoning = fallback_j.get("judgeReasoning", "")
                    raw_summary = fallback_j.get("summaryForNextTrial", "")

                if winner_seat not in ("c1", "c2"):
                    winner_seat = "c1" if s1 >= s2 else "c2"

            if winner_seat == "c1":
                winner_counsel, winner_candidate, loser_candidate = (
                    counsel1_name, c1_candidate, c2_candidate
                )
            else:
                winner_counsel, winner_candidate, loser_candidate = (
                    counsel2_name, c2_candidate, c1_candidate
                )

            key_points = [_extract_text(k) for k in raw_kp if _extract_text(k)][:4] or [
                f"{winner_candidate} delivered stronger risk-adjusted justification for the prompt."
            ]
            judge_reasoning = (
                _extract_text(raw_reasoning)
                or f"{winner_candidate} prevailed on overall rigor."
            )
            summary_next = _extract_text(raw_summary) or judge_reasoning

            trial_result = TrialResult(
                trial_number=trial_num,
                counsel1_name=counsel1_name,
                counsel2_name=counsel2_name,
                c1_candidate=c1_candidate,
                c2_candidate=c2_candidate,
                winner_counsel=winner_counsel,
                winner_candidate=winner_candidate,
                loser_candidate=loser_candidate,
                score_counsel1=s1,
                score_counsel2=s2,
                key_points=key_points,
                judge_reasoning=judge_reasoning,
                summary_for_next_trial=summary_next,
                vote_tally=vote_tally,
                unanimous=unanimous,
                jury_votes=jury_votes,
                tokens_used=trial_tokens,
                sources=trial_sources,
                transcript=transcript,
            )

            session.completed_trials.append(trial_result)
            session.current_champion = winner_candidate
            session.champion_summary = summary_next
            session.next_trial = trial_num + 1

            await session.push_event("trial_complete", {
                **trial_result.model_dump(by_alias=True),
                "totalTokensUsed": session.total_tokens_used,
            })

        if (
            session.stop_requested
            and session.next_trial <= plan.num_trials
            and session.remaining_candidates
        ):
            verdict = _build_verdict_payload(session, is_partial=True)
            await session.push_event("paused_verdict", verdict.model_dump(by_alias=True))
        else:
            verdict = _build_verdict_payload(session, is_partial=False)
            await session.push_event("complete", verdict.model_dump(by_alias=True))

    except asyncio.CancelledError:
        return
    except Exception as exc:
        await session.push_event("error", {
            "sessionId": session.session_id,
            "message": f"Tournament error: {str(exc)}",
            "canRetry": bool(session.remaining_candidates and session.next_trial <= plan.num_trials),
            "completedTrials": len(session.completed_trials),
        })
    finally:
        session.is_running = False
        session.pending_question = None
