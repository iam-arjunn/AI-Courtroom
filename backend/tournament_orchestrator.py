"""
King-of-the-Hill Tournament Orchestrator for AI-Courtroom.
Supports:
- Case Validation Guard (Court Clerk)
- Dynamic legal titles: Counsel for <Candidate>, Chief Judge / The Court
- _extract_text() normalization for all LangChain/Gemini list-block responses
- Tavily web citations ({ title, url })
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

from models import (
    CaseValidationResult,
    MidTrialQuestion,
    SourceItem,
    TournamentStartRequest,
    TournamentVerdict,
    TranscriptEntry,
    TrialPlan,
    TrialResult,
)
from planner import run_planner


# ─── Constants & Session Store ───────────────────────────────────────────────────

SESSION_TTL_SECONDS = 3600  # 1 hour
QUESTION_WAIT_TIMEOUT_SECONDS = 300.0

GREETING_PATTERNS = {
    "hi", "hello", "hey", "yo", "sup", "hola", "good morning",
    "good afternoon", "good evening", "test", "testing", "ok", "okay", "thanks",
}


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


def _extract_text(content: Any) -> str:
    """
    Normalize LangChain/Gemini responses into plain text.
    Strips raw dicts, list blocks, and 'extras': {'signature': ...} artifacts.
    """
    if content is None:
        return ""
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts: list[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                if "text" in item and item["text"]:
                    parts.append(str(item["text"]))
        return "\n".join(p.strip() for p in parts if p and p.strip()).strip()
    if isinstance(content, dict):
        if "text" in content and content["text"]:
            return str(content["text"]).strip()
        return ""
    return str(content).strip()


def _parse_json_object(raw_text: str) -> dict[str, Any]:
    """Extract and parse the first JSON object from model output."""
    text = _extract_text(raw_text)
    if not text:
        return {}
    match = re.search(r"\{.*\}", text, flags=re.DOTALL)
    if not match:
        return {}
    try:
        parsed = json.loads(match.group(0))
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


async def validate_case_prompt(
    prompt: str,
    gemini_api_key: str,
    model: str = "gemini-3.5-flash-lite",
) -> CaseValidationResult:
    """
    Court Clerk Guard: screens incoming prompts before planning or debating.
    Fast-rejects greetings, gibberish, or inputs shorter than 8 characters.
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

    # Quick semantic check with Gemini — permissive: accept ALL substantive topics
    # (including personal finance, investing, mutual funds, career, shopping, opinions, etc.)
    # and reject ONLY greetings, gibberish, or meaningless test inputs.
    try:
        llm = ChatGoogleGenerativeAI(
            model=model,
            google_api_key=gemini_api_key,
            temperature=0.0,
        )
        resp = await llm.ainvoke([
            (
                "system",
                "You are the Court Clerk for AI-Courtroom. Your ONLY job is to reject empty "
                "greetings, small talk, random gibberish, or meaningless test strings "
                "(e.g., 'hi', 'hello there', 'asdfghjk', 'test 123', 'how are you').\n"
                "ACCEPT EVERY substantive question, opinion request, recommendation, or decision "
                "— INCLUDING personal financial advice, mutual funds, stocks, crypto, tax/budgeting, "
                "career, health/fitness, shopping, relationships, legal/business strategy, and "
                "any 'which is best for me?' or 'should I...?' query.\n"
                "Never reject a prompt because it asks for financial, personal, or opinion-based advice. "
                "Return strictly JSON: "
                '{"isValidCase": true/false, "reason": "..."}'
            ),
            ("human", cleaned),
        ])
        data = _parse_json_object(resp.content)
        if "isValidCase" in data:
            return CaseValidationResult(
                is_valid_case=bool(data["isValidCase"]),
                reason=str(data.get("reason", "")).strip() or (
                    "" if data["isValidCase"]
                    else "This is not a valid case. Please enter a real decision, idea, or comparison to analyze."
                ),
            )
    except Exception:
        # If semantic check fails transiently, allow meaningful-length prompts through
        pass

    return CaseValidationResult(is_valid_case=True)


def _fetch_tavily_sources(
    query: str, tavily_api_key: str, max_results: int = 3
) -> tuple[list[SourceItem], str]:
    """
    Fetch web citations and grounded text snippets using Tavily.
    Returns (sources_for_ui, research_brief_for_prompts).
    """
    if not tavily_api_key or not tavily_api_key.strip():
        return [], ""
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
        brief_lines: list[str] = []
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
                    brief_lines.append(f"- [{title}] ({url}): {snippet}")
                else:
                    brief_lines.append(f"- [{title}] ({url})")
        return items, "\n".join(brief_lines)
    except Exception:
        return [], ""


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
) -> Optional[MidTrialQuestion]:
    """
    On-demand mid-trial questioning (any trial, any turn).
    Guarded by allow_mid_trial_questions, max_questions_per_trial cooldown,
    and deduplication against user_context_notes.
    """
    if not session.request.allow_mid_trial_questions:
        return None
    if questions_asked_this_trial >= session.request.max_questions_per_trial:
        return None
    if session.stop_requested:
        return None

    existing_qs = [q.question.lower() for q in session.user_context_notes]
    prompt = (
        f"You are {from_counsel} arguing for '{candidate}' against '{opponent_candidate}'.\n"
        f"Original case: {session.request.prompt}\n"
        f"Trial {trial_number}, Turn {turn}.\n"
        f"Already collected user context:\n{session.format_context_notes()}\n\n"
        "Ask ONE concise personal/contextual question ONLY if a missing fact about the user "
        "would materially change your next argument or the Judge's ruling. "
        "If no new question is needed, set shouldAsk=false.\n"
        'Return strictly JSON: {"shouldAsk": true/false, "question": "...", "purpose": "..."}'
    )
    try:
        resp = await llm.ainvoke(prompt)
        data = _parse_json_object(resp.content)
        if not data.get("shouldAsk"):
            return None
        question_text = _extract_text(data.get("question", ""))
        purpose_text = (
            _extract_text(data.get("purpose", ""))
            or "To sharpen the argument with your specific context."
        )
        if not question_text or len(question_text) < 10:
            return None
        # Deduplication guard
        q_norm = question_text.lower()
        if any(q_norm == prev or q_norm in prev or prev in q_norm for prev in existing_qs):
            return None
    except Exception:
        return None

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

    # Wait for user answer OR stop_requested
    try:
        await asyncio.wait_for(
            session.clarify_event.wait(),
            timeout=QUESTION_WAIT_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        session.latest_answer = ""

    session.pending_question = None

    if session.stop_requested:
        return None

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
    return mid_q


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
        # First-run initialization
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

            await session.push_event("trial_start", {
                "sessionId": session.session_id,
                "trialNumber": trial_num,
                "totalTrials": plan.num_trials,
                "counsel1Name": counsel1_name,
                "counsel2Name": counsel2_name,
                "c1Candidate": c1_candidate,
                "c2Candidate": c2_candidate,
                "turnsPerTrial": plan.turns_per_trial,
                "message": f"Trial {trial_num} of {plan.num_trials}: {counsel1_name} vs {counsel2_name}",
            })

            # Optional Tavily research for this trial (sources for UI + snippets for prompts)
            search_query = f"{c1_candidate} vs {c2_candidate} {req.prompt[:80]}"
            if req.extra_context and req.extra_context.strip():
                search_query += f" {req.extra_context.strip()[:80]}"
            trial_sources, research_brief = await asyncio.to_thread(
                _fetch_tavily_sources,
                search_query,
                req.tavily_api_key,
                3,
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

                    # On-demand mid-trial questioning
                    asked = await _maybe_ask_mid_trial_question(
                        session=session,
                        llm=advocate_llm,
                        trial_number=trial_num,
                        turn=turn,
                        from_counsel=speaker,
                        candidate=my_cand,
                        opponent_candidate=opp_cand,
                        questions_asked_this_trial=questions_asked_this_trial,
                    )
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
                    adv_resp = await advocate_llm.ainvoke(adv_prompt)
                    argument_text = _extract_text(adv_resp.content)

                    entry = TranscriptEntry(
                        speaker=speaker,
                        seat=seat,
                        candidate=my_cand,
                        turn=turn,
                        argument=argument_text,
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
                    })

            if session.stop_requested:
                # Re-queue challenger if trial didn't complete
                session.remaining_candidates.insert(0, c1_candidate)
                break

            # Chief Judge deliberation
            await session.push_event("judging", {
                "trialNumber": trial_num,
                "totalTrials": plan.num_trials,
                "message": f"Chief Judge / The Court is scoring Trial {trial_num}...",
            })

            full_transcript_text = "\n\n".join(
                f"{t.speaker} (Turn {t.turn}): {t.argument}" for t in transcript
            )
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
                "Return strictly JSON with:\n"
                "{\n"
                '  "scoreCounsel1": 0.0 to 10.0,\n'
                '  "scoreCounsel2": 0.0 to 10.0,\n'
                '  "winnerSeat": "c1" or "c2",\n'
                '  "keyPoints": ["3 crisp decision points explaining why the winner prevailed — never start with In Trial X..."],\n'
                '  "judgeReasoning": "1-2 concise sentences",\n'
                '  "summaryForNextTrial": "1 concise sentence capturing the winner strengths for the next round"\n'
                "}"
            )
            judge_resp = await judge_llm.ainvoke(judge_prompt)
            jdata = _parse_json_object(judge_resp.content)

            s1 = _safe_score(jdata.get("scoreCounsel1", 7.5))
            s2 = _safe_score(jdata.get("scoreCounsel2", 7.5))
            winner_seat = str(jdata.get("winnerSeat", "c1" if s1 >= s2 else "c2")).lower()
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

            raw_kp = jdata.get("keyPoints", [])
            key_points = [_extract_text(k) for k in raw_kp if _extract_text(k)][:4] or [
                f"{winner_candidate} delivered stronger risk-adjusted justification for the prompt."
            ]
            judge_reasoning = (
                _extract_text(jdata.get("judgeReasoning", ""))
                or f"{winner_candidate} prevailed on overall rigor."
            )
            summary_next = _extract_text(jdata.get("summaryForNextTrial", "")) or judge_reasoning

            trial_result = TrialResult(
                trial_number=trial_num,
                counsel1_name=counsel1_name,
                counsel2_name=counsel2_name,
                c1_candidate=c1_candidate,
                c2_candidate=c2_candidate,
                winner_counsel=winner_counsel,
                winner_candidate=winner_candidate,
                loser_candidate=loser_candidate,
                score_counsel1=round(s1, 1),
                score_counsel2=round(s2, 1),
                key_points=key_points,
                judge_reasoning=judge_reasoning,
                summary_for_next_trial=summary_next,
                sources=trial_sources,
                transcript=transcript,
            )

            session.completed_trials.append(trial_result)
            session.current_champion = winner_candidate
            session.champion_summary = summary_next
            session.next_trial = trial_num + 1

            await session.push_event("trial_complete", trial_result.model_dump(by_alias=True))

        # Loop ended: either paused or complete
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
        await session.push_event("error", {"message": f"Tournament error: {str(exc)}"})
    finally:
        session.is_running = False
        session.pending_question = None