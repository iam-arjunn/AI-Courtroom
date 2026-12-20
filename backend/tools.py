"""
Tool setup for courtroom advocate agents.
Provides web search capability via Tavily.
"""
from __future__ import annotations

from langchain_tavily import TavilySearch


def create_search_tool(
    tavily_api_key: str, max_results: int = 5
) -> TavilySearch:
    """Create a Tavily web search tool for advocate agents."""
    return TavilySearch(max_results=max_results, tavily_api_key=tavily_api_key)
