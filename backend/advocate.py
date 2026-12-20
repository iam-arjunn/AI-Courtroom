"""
Advocate agent with web search tools.
Uses LangGraph ReAct agent for research, then structured output for formatting.
"""
from __future__ import annotations

import json
import logging
import re
from typing import Any

from langchain.agents import create_agent
from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, Field

from models import CaseFraming, OpeningArgument, Rebuttal
from prompts import (
    build_advocate_system_prompt,
    build_advocate_user_prompt,
    build_rebuttal_system_prompt,
    build_rebuttal_user_prompt,
)
from tools import create_search_tool

logger = logging.getLogger(__name__)


# ─── Structured output schemas ───────────────────────────────────────────────────


class _OpeningOutput(BaseModel):
    points: list[str] = Field(description="Exactly 3 argument points")


class _RebuttalOutput(BaseModel):
    rebuttalPoints: list[str] = Field(description="Exactly 3 rebuttal points")


# ─── Helpers ─────────────────────────────────────────────────────────────────────


def _extract_text(content: Any) -> str:
    """Normalize LangChain AIMessage content (str or list of content blocks) to str."""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict):
                text = block.get("text")
                if isinstance(text, str):
                    parts.append(text)
        return "\n".join(parts).strip()
    return str(content) if content is not None else ""


def _collect_urls(data: Any, target: list[str]) -> None:
    """Recursively collect URL fields from tool result payloads."""
    if isinstance(data, str):
        try:
            parsed = json.loads(data)
            _collect_urls(parsed, target)
            return
        except json.JSONDecodeError:
            urls = re.findall(r"https?://[^\s'\"<>)\]]+", data)
            target.extend(urls[:5])
            return

    if isinstance(data, list):
        for item in data:
            _collect_urls(item, target)
    elif isinstance(data, dict):
        url = data.get("url")
        if isinstance(url, str) and url.startswith(("http://", "https://")):
            target.append(url)
        results = data.get("results")
        if isinstance(results, list):
            for item in results:
                _collect_urls(item, target)


def _extract_sources(messages: list[Any]) -> list[str]:
    """Extract web search source URLs from tool messages in the agent trace."""
    sources: list[str] = []
    for msg in messages:
        if not (hasattr(msg, "type") and msg.type == "tool"):
            continue
        try:
            _collect_urls(msg.content, sources)
        except Exception:
            continue

    # Deduplicate while preserving order, cap at 8
    seen: set[str] = set()
    unique: list[str] = []
    for s in sources:
        if s not in seen:
            seen.add(s)
            unique.append(s)
    return unique[:8]


async def _run_research_agent(
    system_prompt: str,
    user_prompt: str,
    gemini_api_key: str,
    tavily_api_key: str,
    model: str,
    temperature: float,
) -> tuple[str, list[str]]:
    """
    Run a ReAct agent with optional web search, returning (response_text, sources).
    Falls back to a plain LLM call when no Tavily key is configured or search fails.
    """
    llm = ChatGoogleGenerativeAI(
        model=model,
        google_api_key=gemini_api_key,
        temperature=temperature,
    )

    messages_input = [
        SystemMessage(content=system_prompt),
        HumanMessage(content=user_prompt),
    ]

    if tavily_api_key.strip():
        try:
            search_tool = create_search_tool(tavily_api_key.strip())
            agent = create_agent(
                llm,
                tools=[search_tool],
                system_prompt=system_prompt,
            )
            result = await agent.ainvoke(
                {"messages": [HumanMessage(content=user_prompt)]},
                config={"recursion_limit": 12},
            )
            all_messages = result.get("messages", [])
            response_text = _extract_text(all_messages[-1].content) if all_messages else ""
            sources = _extract_sources(all_messages)
            return response_text, sources
        except Exception as exc:
            logger.warning(
                "ReAct research agent failed (%s); falling back to direct LLM call.",
                exc,
            )

    result = await llm.ainvoke(messages_input)
    return _extract_text(result.content), []


async def _structure_opening(
    research_text: str,
    counsel_label: str,
    gemini_api_key: str,
    model: str,
) -> list[str]:
    """Convert free-form research into exactly 3 structured argument points."""
    llm = ChatGoogleGenerativeAI(
        model=model,
        google_api_key=gemini_api_key,
        temperature=0.1,
    )
    structured = llm.with_structured_output(_OpeningOutput)

    formatted: _OpeningOutput = await structured.ainvoke(
        [
            SystemMessage(
                content=(
                    "Extract exactly 3 opening argument points from the research below. "
                    "Each point should be a concise, evidence-rich paragraph. "
                    "Return JSON with a 'points' array of 3 strings."
                )
            ),
            HumanMessage(
                content=f"Counsel: {counsel_label}\n\nResearch findings:\n{research_text}"
            ),
        ]
    )
    return formatted.points[:3] if formatted.points else [research_text]


async def _structure_rebuttal(
    research_text: str,
    counsel_label: str,
    gemini_api_key: str,
    model: str,
) -> list[str]:
    """Convert free-form research into exactly 3 structured rebuttal points."""
    llm = ChatGoogleGenerativeAI(
        model=model,
        google_api_key=gemini_api_key,
        temperature=0.1,
    )
    structured = llm.with_structured_output(_RebuttalOutput)

    formatted: _RebuttalOutput = await structured.ainvoke(
        [
            SystemMessage(
                content=(
                    "Extract exactly 3 cross-examination rebuttal points from the research. "
                    "Each point should directly counter one of the opponent's arguments "
                    "with specific evidence. Return JSON with a 'rebuttalPoints' array."
                )
            ),
            HumanMessage(
                content=f"Counsel: {counsel_label}\n\nRebuttal research:\n{research_text}"
            ),
        ]
    )
    return formatted.rebuttalPoints[:3] if formatted.rebuttalPoints else [research_text]


# ─── Public API ──────────────────────────────────────────────────────────────────


async def run_advocate_opening(
    counsel_number: int,
    framing: CaseFraming,
    user_context: str,
    gemini_api_key: str,
    tavily_api_key: str,
    model: str,
    temperature: float,
) -> OpeningArgument:
    """Run an advocate agent with web search to produce an opening argument."""
    label = framing.counsel1_label if counsel_number == 1 else framing.counsel2_label

    system_prompt = build_advocate_system_prompt(counsel_number, framing, user_context)
    user_prompt = build_advocate_user_prompt(counsel_number, framing)

    research_text, sources = await _run_research_agent(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        gemini_api_key=gemini_api_key,
        tavily_api_key=tavily_api_key,
        model=model,
        temperature=temperature,
    )

    points = await _structure_opening(research_text, label, gemini_api_key, model)

    return OpeningArgument(
        counsel_label=label,
        points=points,
        sources=sources,
    )


async def run_advocate_rebuttal(
    counsel_number: int,
    framing: CaseFraming,
    opponent_opening: OpeningArgument,
    user_context: str,
    gemini_api_key: str,
    tavily_api_key: str,
    model: str,
    temperature: float,
) -> Rebuttal:
    """Run an advocate agent with web search to produce a rebuttal."""
    label = framing.counsel1_label if counsel_number == 1 else framing.counsel2_label

    system_prompt = build_rebuttal_system_prompt(counsel_number, framing, user_context)
    user_prompt = build_rebuttal_user_prompt(counsel_number, framing, opponent_opening)

    research_text, sources = await _run_research_agent(
        system_prompt=system_prompt,
        user_prompt=user_prompt,
        gemini_api_key=gemini_api_key,
        tavily_api_key=tavily_api_key,
        model=model,
        temperature=temperature,
    )

    rebuttal_points = await _structure_rebuttal(
        research_text, label, gemini_api_key, model
    )

    return Rebuttal(
        counsel_label=label,
        rebuttal_points=rebuttal_points,
        sources=sources,
    )
