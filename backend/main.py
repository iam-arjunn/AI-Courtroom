"""
FastAPI application for AI-Courtroom v3 King-of-the-Hill Tournament Engine.

Run with:
  cd backend
  uvicorn main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import json
import os
import re
import uuid
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse

from models import (
    SupabaseSetupRequest,
    TestConnectionRequest,
    TournamentAnswerRequest,
    TournamentPlanRequest,
    TournamentStartRequest,
    TrialPlan,
)
from planner import run_planner
from tournament_orchestrator import (
    TournamentSession,
    active_tournaments,
    cleanup_expired_sessions,
    run_tournament,
    stop_tournament_session,
    submit_mid_trial_answer,
    validate_case_prompt,
)


def _get_cors_origins() -> list[str]:
    """Read allowed CORS origins from CORS_ORIGINS env var (comma-separated)."""
    raw = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,https://iam-arjunn.github.io",
    )
    origins = [origin.strip() for origin in raw.split(",") if origin.strip()]
    return origins or ["https://iam-arjunn.github.io"]


async def _session_cleanup_loop() -> None:
    while True:
        await asyncio.sleep(300)
        cleanup_expired_sessions()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    cleanup_task = asyncio.create_task(_session_cleanup_loop())
    yield
    cleanup_task.cancel()
    for ts in list(active_tournaments.values()):
        ts.stop_requested = True
        ts.clarify_event.set()
        if ts.task is not None and not ts.task.done():
            ts.task.cancel()
    active_tournaments.clear()


app = FastAPI(
    title="AI-Courtroom API",
    description="Multi-agent King-of-the-Hill tournament decision engine — LangChain + Gemini + Tavily",
    version="3.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Tournament Engine Endpoints ─────────────────────────────────────────────────


@app.post("/api/tournament/plan", response_model=TrialPlan)
async def plan_tournament(request: TournamentPlanRequest) -> TrialPlan:
    """Runs the 4th Agent (Trial Strategist) and returns a clamped TrialPlan."""
    if not request.gemini_api_key.strip():
        raise HTTPException(status_code=400, detail="Gemini API key is required.")
    if not request.prompt.strip():
        raise HTTPException(status_code=400, detail="Decision prompt is required.")

    validation = await validate_case_prompt(
        prompt=request.prompt,
        gemini_api_key=request.gemini_api_key.strip(),
        model=request.model,
    )
    if not validation.is_valid_case:
        raise HTTPException(
            status_code=422,
            detail=validation.reason
            or "This is not a valid case. Please enter a real decision, idea, or comparison to analyze.",
        )

    return await run_planner(
        prompt=request.prompt.strip(),
        gemini_api_key=request.gemini_api_key.strip(),
        model=request.model,
        max_trials=request.max_trials,
        max_turns_per_trial=request.max_turns_per_trial,
        token_limit=request.token_limit,
        extra_context=request.extra_context,
        skip_clarification=request.skip_clarification,
    )


@app.post("/api/tournament/stream")
async def stream_tournament(request: TournamentStartRequest, raw_req: Request) -> EventSourceResponse:
    """Starts a validated King-of-the-Hill tournament SSE stream."""
    if not request.gemini_api_key.strip():
        raise HTTPException(status_code=400, detail="Gemini API key is required.")

    validation = await validate_case_prompt(
        prompt=request.prompt,
        gemini_api_key=request.gemini_api_key.strip(),
        model=request.model,
    )
    if not validation.is_valid_case:
        msg = (
            validation.reason
            or "This is not a valid case. Please enter a real decision, idea, or comparison to analyze."
        )

        async def invalid_gen() -> AsyncGenerator[dict[str, str], None]:
            yield {"event": "invalid_case", "data": json.dumps({"message": msg})}

        return EventSourceResponse(invalid_gen())

    plan = request.plan
    if plan is None:
        plan = await run_planner(
            prompt=request.prompt.strip(),
            gemini_api_key=request.gemini_api_key.strip(),
            model=request.model,
            max_trials=request.max_trials,
            max_turns_per_trial=request.max_turns_per_trial,
            token_limit=request.token_limit,
            extra_context=request.extra_context,
            skip_clarification=True,
        )

    session_id = f"sess-{uuid.uuid4().hex[:8]}"
    session = TournamentSession(session_id=session_id, request=request, plan=plan)
    active_tournaments[session_id] = session

    task = asyncio.create_task(run_tournament(session))
    session.task = task

    async def event_generator() -> AsyncGenerator[dict[str, str], None]:
        stream_finished = False
        try:
            while True:
                if await raw_req.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(session.event_queue.get(), timeout=25.0)
                    yield event
                    if event.get("event") in ("complete", "paused_verdict", "error"):
                        stream_finished = True
                        break
                except asyncio.TimeoutError:
                    yield {"comment": "keepalive"}
        finally:
            if not stream_finished and not task.done():
                session.stop_requested = True
                session.clarify_event.set()

    return EventSourceResponse(event_generator())


@app.post("/api/tournament/{session_id}/answer")
async def answer_mid_trial_question(
    session_id: str, request: TournamentAnswerRequest
) -> dict[str, str]:
    """Submits user's answer (or '' to skip) to unblock an active mid-trial question."""
    status = submit_mid_trial_answer(session_id, request.question_id, request.answer)
    if status == "not_found":
        raise HTTPException(status_code=404, detail="Tournament session not found.")
    if status == "stale_question":
        raise HTTPException(status_code=409, detail="Question is no longer active.")
    return {"status": "ok"}


@app.post("/api/tournament/{session_id}/stop")
async def stop_tournament(session_id: str) -> dict[str, str]:
    """Requests clean stop after current step; triggers interim Judge verdict."""
    ok = stop_tournament_session(session_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Tournament session not found.")
    return {"status": "stopping"}


@app.post("/api/tournament/{session_id}/resume")
async def resume_tournament(session_id: str, raw_req: Request) -> EventSourceResponse:
    """Re-attaches SSE stream from next_trial using saved session state (also used for Retry)."""
    session = active_tournaments.get(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Tournament session not found or expired.")

    while not session.event_queue.empty():
        try:
            session.event_queue.get_nowait()
        except asyncio.QueueEmpty:
            break

    if session.task is not None and not session.task.done() and session.stop_requested:
        try:
            await asyncio.wait_for(asyncio.shield(session.task), timeout=10.0)
        except asyncio.TimeoutError:
            session.task.cancel()

    if session.pending_question is not None:
        pq = session.pending_question
        await session.push_event("ask_user", {
            "sessionId": session.session_id,
            "questionId": pq.question_id,
            "trialNumber": pq.trial_number,
            "turn": pq.turn,
            "fromCounsel": pq.from_counsel,
            "question": pq.question,
            "purpose": pq.purpose,
        })

    if not session.is_running and (session.task is None or session.task.done()):
        session.task = asyncio.create_task(run_tournament(session))

    async def event_generator() -> AsyncGenerator[dict[str, str], None]:
        stream_finished = False
        try:
            while True:
                if await raw_req.is_disconnected():
                    break
                try:
                    event = await asyncio.wait_for(session.event_queue.get(), timeout=25.0)
                    yield event
                    if event.get("event") in ("complete", "paused_verdict", "error"):
                        stream_finished = True
                        break
                except asyncio.TimeoutError:
                    yield {"comment": "keepalive"}
        finally:
            if not stream_finished and session.task is not None and not session.task.done():
                session.stop_requested = True
                session.clarify_event.set()

    return EventSourceResponse(event_generator())


# ─── Utility Endpoints ───────────────────────────────────────────────────────────


@app.post("/api/test-connection")
async def test_connection(request: TestConnectionRequest) -> dict[str, str]:
    try:
        from langchain_google_genai import ChatGoogleGenerativeAI

        llm = ChatGoogleGenerativeAI(
            model=request.model,
            google_api_key=request.gemini_api_key,
            temperature=0,
        )
        result = await llm.ainvoke("Reply with OK")
        if result and result.content:
            return {"status": "ok", "message": "Connection successful."}
        raise HTTPException(status_code=500, detail="Empty response from Gemini.")
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/models")
async def list_models(request: TestConnectionRequest) -> dict[str, list[dict[str, str]]]:
    if not request.gemini_api_key.strip():
        raise HTTPException(status_code=400, detail="Gemini API key is required.")
    import httpx

    url = "https://generativelanguage.googleapis.com/v1beta/models"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.get(url, params={"key": request.gemini_api_key.strip()})
            resp.raise_for_status()
            payload = resp.json()
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=exc.response.status_code, detail=exc.response.text)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    models: list[dict[str, str]] = []
    for item in payload.get("models", []):
        methods = item.get("supportedGenerationMethods", [])
        name = str(item.get("name", ""))
        if "generateContent" not in methods or not name.startswith("models/gemini"):
            continue
        model_id = name.removeprefix("models/")
        display = str(item.get("displayName", model_id))
        models.append({"value": model_id, "label": display})

    return {"models": models}


def _extract_supabase_project_ref(url_or_ref: str) -> str:
    """Extract and strictly validate a Supabase project reference ID."""
    cleaned = url_or_ref.strip().rstrip("/")
    match = re.search(r"https?://([a-z0-9-]+)\.supabase\.co", cleaned, flags=re.IGNORECASE)
    ref = match.group(1).lower() if match else cleaned.lower()
    if not re.fullmatch(r"[a-z0-9]{10,40}", ref):
        raise HTTPException(
            status_code=400,
            detail="Invalid Supabase Project URL or ref. Expected format: https://<project-ref>.supabase.co",
        )
    return ref


@app.post("/api/storage/supabase/setup")
async def setup_supabase_table(request: SupabaseSetupRequest) -> dict[str, str]:
    """
    One-time table & RLS policy bootstrap using the user's Supabase Personal Access Token (sbp_...).
    The token is used strictly for this single Management API call and never logged or stored.
    """
    token = request.access_token.strip()
    if not token:
        raise HTTPException(status_code=400, detail="Supabase Personal Access Token is required.")

    project_ref = _extract_supabase_project_ref(request.project_url_or_ref)
    table_name = request.table_name.strip() or "courtroom_history"
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]{0,62}", table_name):
        raise HTTPException(
            status_code=400,
            detail="Invalid table name. Use letters, numbers, and underscores only.",
        )

    policy_name = f"{table_name}_anon_all"
    sql = f"""
CREATE TABLE IF NOT EXISTS public.{table_name} (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'TOURNAMENT',
  user_prompt TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.{table_name} ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = '{table_name}'
      AND policyname = '{policy_name}'
  ) THEN
    CREATE POLICY {policy_name}
      ON public.{table_name}
      FOR ALL
      TO anon, authenticated
      USING (true)
      WITH CHECK (true);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
""".strip()

    import httpx

    api_url = f"https://api.supabase.com/v1/projects/{project_ref}/database/query"
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                api_url,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
                json={"query": sql},
            )
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to reach Supabase API: {str(exc)}")

    if resp.status_code in (401, 403):
        raise HTTPException(
            status_code=resp.status_code,
            detail="Invalid or unauthorized Supabase Personal Access Token (sbp_...).",
        )
    if resp.status_code == 404:
        raise HTTPException(
            status_code=404,
            detail=f"Supabase project '{project_ref}' not found for this access token.",
        )
    if resp.status_code >= 400:
        detail = resp.text
        try:
            err_json = resp.json()
            if isinstance(err_json, dict) and err_json.get("message"):
                detail = str(err_json["message"])
        except Exception:
            pass
        raise HTTPException(status_code=resp.status_code, detail=detail)

    return {
        "status": "ok",
        "projectRef": project_ref,
        "tableName": table_name,
        "message": f"Table 'public.{table_name}' and RLS policy are ready.",
    }


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    return {
        "status": "healthy",
        "activeTournaments": len(active_tournaments),
    }
