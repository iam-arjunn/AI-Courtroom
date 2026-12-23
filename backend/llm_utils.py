"""
Shared LLM utilities for AI-Courtroom:
- Plain-text normalization (strips Gemini list blocks / signature extras)
- Exact token usage extraction from LangChain AIMessage metadata
- Exponential backoff retry on HTTP 429 / 503 / transient rate limits
- Strict structured output via with_structured_output(include_raw=True)
"""
from __future__ import annotations

import asyncio
import json
import logging
import re
from typing import Any, TypeVar

from pydantic import BaseModel

logger = logging.getLogger(__name__)

T = TypeVar("T", bound=BaseModel)


def extract_text(content: Any) -> str:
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
            elif isinstance(item, dict) and item.get("text"):
                parts.append(str(item["text"]))
        return "\n".join(p.strip() for p in parts if p and p.strip()).strip()
    if isinstance(content, dict) and content.get("text"):
        return str(content["text"]).strip()
    return str(content).strip()


def parse_json_object(raw_text: Any) -> dict[str, Any]:
    """Extract and parse the first JSON object from model output."""
    text = extract_text(raw_text)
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


def extract_token_usage(message: Any) -> int:
    """Extract total token count from a LangChain AIMessage."""
    if message is None:
        return 0

    usage = getattr(message, "usage_metadata", None)
    if isinstance(usage, dict):
        total = usage.get("total_tokens")
        if isinstance(total, (int, float)) and total > 0:
            return int(total)
        inp = usage.get("input_tokens") or 0
        out = usage.get("output_tokens") or 0
        if isinstance(inp, (int, float)) and isinstance(out, (int, float)):
            combined = int(inp + out)
            if combined > 0:
                return combined

    resp_meta = getattr(message, "response_metadata", None)
    if isinstance(resp_meta, dict):
        for key in ("token_usage", "usage_metadata", "usage"):
            meta_usage = resp_meta.get(key)
            if isinstance(meta_usage, dict):
                total = (
                    meta_usage.get("total_tokens")
                    or meta_usage.get("total_token_count")
                )
                if isinstance(total, (int, float)) and total > 0:
                    return int(total)
                inp = meta_usage.get("prompt_token_count") or meta_usage.get("input_tokens") or 0
                out = meta_usage.get("candidates_token_count") or meta_usage.get("output_tokens") or 0
                if isinstance(inp, (int, float)) and isinstance(out, (int, float)):
                    combined = int(inp + out)
                    if combined > 0:
                        return combined

    return 0


def is_retryable_llm_error(exc: Exception) -> bool:
    """Return True for HTTP 429/503, quota, rate-limit, or transient overload errors."""
    msg = str(exc).lower()
    tokens = (
        "429",
        "503",
        "resource_exhausted",
        "rate limit",
        "rate_limit",
        "too many requests",
        "quota",
        "overloaded",
        "temporarily unavailable",
        "service unavailable",
        "deadline exceeded",
        "timed out",
    )
    return any(tok in msg for tok in tokens)


async def invoke_with_retry(
    llm: Any,
    messages: Any,
    *,
    max_retries: int = 3,
    base_delay: float = 1.0,
) -> tuple[Any, int]:
    """Invoke an async LangChain chat model with exponential backoff; returns (message, tokens)."""
    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            resp = await llm.ainvoke(messages)
            return resp, extract_token_usage(resp)
        except Exception as exc:
            last_exc = exc
            if attempt < max_retries and is_retryable_llm_error(exc):
                delay = base_delay * (2 ** attempt)
                logger.warning(
                    "Retryable LLM error on attempt %d/%d (%s). Retrying in %.1fs...",
                    attempt + 1,
                    max_retries + 1,
                    exc,
                    delay,
                )
                await asyncio.sleep(delay)
                continue
            raise
    assert last_exc is not None
    raise last_exc


async def invoke_structured_with_retry(
    llm: Any,
    schema_cls: type[T],
    messages: Any,
    *,
    max_retries: int = 3,
    base_delay: float = 1.0,
) -> tuple[T | None, int, dict[str, Any]]:
    """
    Invoke LLM using strict Pydantic structured output with include_raw=True and retry/backoff.
    Returns (parsed_model_or_none, tokens_used, fallback_dict).
    """
    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            structured = llm.with_structured_output(schema_cls, include_raw=True)
            bundle = await structured.ainvoke(messages)
            if isinstance(bundle, dict):
                raw_msg = bundle.get("raw")
                tokens = extract_token_usage(raw_msg)
                parsed = bundle.get("parsed")
                if isinstance(parsed, schema_cls):
                    return parsed, tokens, {}
                if raw_msg is not None:
                    return None, tokens, parse_json_object(getattr(raw_msg, "content", ""))
            if isinstance(bundle, schema_cls):
                return bundle, 0, {}
            return None, 0, {}
        except Exception as exc:
            last_exc = exc
            if attempt < max_retries and is_retryable_llm_error(exc):
                delay = base_delay * (2 ** attempt)
                logger.warning(
                    "Retryable structured LLM error on attempt %d/%d (%s). Retrying in %.1fs...",
                    attempt + 1,
                    max_retries + 1,
                    exc,
                    delay,
                )
                await asyncio.sleep(delay)
                continue
            # If structured mode isn't supported for this model/call, fall back once to plain invoke
            logger.warning("Structured output failed (%s); falling back to JSON extraction.", exc)
            resp, tokens = await invoke_with_retry(
                llm,
                messages,
                max_retries=1,
                base_delay=base_delay,
            )
            return None, tokens, parse_json_object(getattr(resp, "content", ""))
    assert last_exc is not None
    raise last_exc
