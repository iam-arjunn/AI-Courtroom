"""
Case Framing agent — classifies case mode, optionally searches the web to pick
real top contenders for open-ended queries, and generates clarifying questions.
"""
from __future__ import annotations

import logging
from typing import Any

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from pydantic import BaseModel, Field

from models import CaseFraming, CaseMode, ClarifyingQuestion
from prompts import FRAMER_SYSTEM, build_framer_user_prompt
from tools import create_search_tool

logger = logging.getLogger(__name__)


class _ClarifyingQuestionSchema(BaseModel):
    id: str = ""
    question: str = ""
    fromCounsel: str = ""
    purpose: str = ""


class _FramingOutput(BaseModel):
    """Structured output from the framing agent."""

    caseMode: str = ""
    caseTitle: str = ""
    counsel1Label: str = ""
    counsel2Label: str = ""
    counsel1Thesis: str = ""
    counsel2Thesis: str = ""
    clarifyingQuestions: list[_ClarifyingQuestionSchema] = Field(default_factory=list)


def _summarize_search_results(raw: Any) -> str:
    """Turn Tavily search output into compact text context for the framer."""
    if raw is None:
        return ""
    if isinstance(raw, str):
        return raw[:3000]
    if isinstance(raw, dict):
        results = raw.get("results", [])
        if isinstance(results, list) and results:
            lines: list[str] = []
            for item in results[:5]:
                if isinstance(item, dict):
                    title = str(item.get("title", "")).strip()
                    content = str(item.get("content", "")).strip()[:400]
                    url = str(item.get("url", "")).strip()
                    lines.append(f"- {title} ({url}): {content}")
            return "\n".join(lines)
        return str(raw)[:3000]
    if isinstance(raw, list):
        lines = []
        for item in raw[:5]:
            if isinstance(item, dict):
                title = str(item.get("title", "")).strip()
                content = str(item.get("content", "")).strip()[:400]
                url = str(item.get("url", "")).strip()
                lines.append(f"- {title} ({url}): {content}")
            else:
                lines.append(f"- {str(item)[:300]}")
        return "\n".join(lines)
    return str(raw)[:3000]


async def run_framing(
    user_input: str,
    gemini_api_key: str,
    model: str,
    tavily_api_key: str = "",
) -> tuple[CaseFraming, list[ClarifyingQuestion]]:
    """
    Run the case framing agent to classify the case, pick concrete real-world
    options (grounded with web search when Tavily is configured), and generate
    clarifying questions.

    Returns:
        (CaseFraming, list[ClarifyingQuestion])
    """
    web_research = ""
    if tavily_api_key.strip():
        try:
            search_tool = create_search_tool(tavily_api_key.strip(), max_results=5)
            raw_results = await search_tool.ainvoke({"query": user_input})
            web_research = _summarize_search_results(raw_results)
        except Exception as exc:
            logger.warning("Framing web search failed, continuing without it: %s", exc)

    llm = ChatGoogleGenerativeAI(
        model=model,
        google_api_key=gemini_api_key,
        temperature=0.2,
    )

    structured_llm = llm.with_structured_output(_FramingOutput)

    result: _FramingOutput = await structured_llm.ainvoke(
        [
            SystemMessage(content=FRAMER_SYSTEM),
            HumanMessage(content=build_framer_user_prompt(user_input, web_research)),
        ]
    )

    mode_str = result.caseMode.strip().upper()
    if mode_str not in ("SINGLE_IDEA", "THIS_VS_THAT"):
        mode_str = "THIS_VS_THAT"

    framing = CaseFraming(
        case_mode=CaseMode(mode_str),
        case_title=result.caseTitle or "Untitled Case",
        counsel1_label=result.counsel1Label or "Counsel 1",
        counsel2_label=result.counsel2Label or "Counsel 2",
        counsel1_thesis=result.counsel1Thesis or "",
        counsel2_thesis=result.counsel2Thesis or "",
    )

    questions: list[ClarifyingQuestion] = []
    for q in result.clarifyingQuestions:
        if q.question.strip():
            questions.append(
                ClarifyingQuestion(
                    question=q.question,
                    from_counsel=q.fromCounsel or framing.counsel1_label,
                    purpose=q.purpose or "To better tailor arguments",
                )
            )

    return framing, questions
