"""
FastAPI application for AI-Courtroom backend.
Provides SSE streaming for real-time courtroom proceedings.

Run with:
  cd backend
  uvicorn main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import uuid
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from sse_starlette.sse import EventSourceResponse

from models import CaseStartRequest, ClarifyRequest, TestConnectionRequest
from orchestrator import CaseState, active_cases, run_case_orchestrator


def _cancel_state(case_state: CaseState) -> None:
    """Signal cancellation and cancel any in-flight orchestrator task."""
    case_state.cancelled = True
    case_state.clarify_event.set()
    if case_state.task is not None and not case_state.task.done():
        case_state.task.cancel()


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    yield
    for cs in list(active_cases.values()):
        _cancel_state(cs)
    active_cases.clear()


app = FastAPI(
    title="AI-Courtroom API",
    description="Multi-agent adversarial reasoning engine — LangChain + Gemini + Tavily",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Endpoints ───────────────────────────────────────────────────────────────────


@app.post("/api/case/start")
async def start_case(request: CaseStartRequest) -> dict[str, str]:
    """Start a new courtroom case. Returns caseId for SSE streaming."""
    if not request.gemini_api_key.strip():
        raise HTTPException(status_code=400, detail="Gemini API key is required.")

    case_id = str(uuid.uuid4())
    case_state = CaseState(case_id=case_id, request=request)
    active_cases[case_id] = case_state

    case_state.task = asyncio.create_task(run_case_orchestrator(case_state))

    return {"caseId": case_id}


@app.get("/api/case/{case_id}/stream")
async def stream_case_events(case_id: str, request: Request) -> EventSourceResponse:
    """SSE endpoint streaming real-time courtroom events."""
    if case_id not in active_cases:
        raise HTTPException(status_code=404, detail="Case not found.")

    case_state = active_cases[case_id]

    async def event_generator() -> AsyncGenerator[dict[str, str], None]:
        try:
            while True:
                if await request.is_disconnected():
                    _cancel_state(case_state)
                    break

                try:
                    event = await asyncio.wait_for(
                        case_state.event_queue.get(),
                        timeout=30.0,
                    )
                    yield event

                    if event.get("event") in ("complete", "error"):
                        break
                except asyncio.TimeoutError:
                    yield {"comment": "keepalive"}
                    continue
        finally:
            active_cases.pop(case_id, None)

    return EventSourceResponse(event_generator())


@app.post("/api/case/{case_id}/clarify")
async def submit_clarification(
    case_id: str, request: ClarifyRequest
) -> dict[str, str]:
    """Submit user's answers to clarifying questions."""
    if case_id not in active_cases:
        raise HTTPException(status_code=404, detail="Case not found.")

    case_state = active_cases[case_id]
    case_state.clarify_answers = request.answers
    case_state.clarify_event.set()

    return {"status": "ok"}


@app.post("/api/case/{case_id}/cancel")
async def cancel_case(case_id: str) -> dict[str, str]:
    """Cancel an active courtroom proceeding."""
    if case_id not in active_cases:
        raise HTTPException(status_code=404, detail="Case not found.")

    case_state = active_cases[case_id]
    _cancel_state(case_state)

    await case_state.push_event("error", {"message": "Case cancelled by user."})

    return {"status": "cancelled"}


@app.post("/api/test-connection")
async def test_connection(request: TestConnectionRequest) -> dict[str, str]:
    """Test Gemini API connectivity."""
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
    """Fetch Gemini models supporting generateContent for the supplied API key."""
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


@app.get("/api/health")
async def health_check() -> dict[str, object]:
    """Health check endpoint."""
    return {"status": "healthy", "activeCases": len(active_cases)}
