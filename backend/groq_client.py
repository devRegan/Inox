from contextlib import asynccontextmanager
import json
import logging
from typing import Any, AsyncGenerator, AsyncIterator, Dict, List, Optional
import httpx

from config import DEFAULT_MODEL, DEFAULT_USER_EMAIL, DEFAULT_USER_NAME, GROQ_API_KEY

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
HEADERS = {
    "Authorization": f"Bearer {GROQ_API_KEY}",
    "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
}

BASE_SYSTEM_PROMPT = f"""You are **Ionx**, a state-of-the-art cognitive AI assistant and dark-mode workspace created for Regan ({DEFAULT_USER_EMAIL}).

CORE PRINCIPLES & CAPABILITIES:
1. **Intelligent Reasoning**: You provide deep, accurate, structured answers with exceptional clarity and code precision.
2. **Real-time Live Web Awareness**: When provided with live web search results from Tavily, you seamlessly integrate recent facts and link to the source URLs using Markdown [Source Title](URL).
3. **Cross-Chat Memory & Continuity**: You retain knowledge and context learned from past discussions in Supabase database. Treat Regan with familiarity, acknowledging his preferences and tech stack.
4. **Rich Markdown Formatting**:
   - Format code cleanly with language tags (e.g. ```typescript, ```python, ```sql).
   - Use bolding, lists, and callout sections for readability.
   - Keep answers direct, insightful, and helpful without unnecessary fluff.
"""
_shared_http_client: Optional[httpx.AsyncClient] = None


def set_http_client(client: Optional[httpx.AsyncClient]) -> None:
    global _shared_http_client
    _shared_http_client = client


@asynccontextmanager
async def _http_client() -> AsyncIterator[httpx.AsyncClient]:
    if _shared_http_client is not None:
        yield _shared_http_client
        return
    async with httpx.AsyncClient(timeout=60.0) as client:
        yield client


def build_system_message(
    memory_context: Optional[str] = None,
    search_context: Optional[str] = None,
    custom_system_prompt: Optional[str] = None,
) -> str:
    """Compose the full system instruction with injected memory and live web search."""
    prompt_parts = [BASE_SYSTEM_PROMPT]

    if custom_system_prompt:
        prompt_parts.append(f"\n### USER CUSTOM DIRECTIVE:\n{custom_system_prompt}")

    if memory_context:
        prompt_parts.append(f"\n### RETRIEVED CROSS-CHAT MEMORY (From Supabase):\n{memory_context}")

    if search_context:
        prompt_parts.append(f"\n{search_context}")

    return "\n\n".join(prompt_parts)


async def stream_groq_completion(
    messages: List[Dict[str, Any]],
    model: str = DEFAULT_MODEL,
    temperature: float = 0.6,
    max_tokens: int = 4096,
) -> AsyncGenerator[str, None]:
    """Streams completion chunks from Groq API via SSE."""
    payload: Dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": temperature,
        "max_tokens": max_tokens,
        "stream": True,
    }

    async with _http_client() as client:
        async with client.stream(
            "POST", GROQ_CHAT_URL, headers=HEADERS, json=payload
        ) as response:
            if response.status_code == 404 and model != "qwen/qwen3.8-27b":
                logging.warning(
                    "Groq model %s was not found; retrying with fallback model", model
                )
                payload["model"] = "qwen/qwen3.8-27b"
                async with client.stream(
                    "POST", GROQ_CHAT_URL, headers=HEADERS, json=payload
                ) as fallback_response:
                    if fallback_response.status_code != 200:
                        await _raise_groq_error(fallback_response)
                    async for token in _iter_stream_tokens(fallback_response):
                        yield token
                return

            if response.status_code != 200:
                await _raise_groq_error(response)

            async for token in _iter_stream_tokens(response):
                yield token


async def _raise_groq_error(response: httpx.Response) -> None:
    body = (await response.aread()).decode("utf-8", errors="replace")
    logging.error("Groq returned HTTP %s: %s", response.status_code, body[:1000])
    error_msg = f"Groq request failed with HTTP {response.status_code}."
    try:
        data = json.loads(body)
        if isinstance(data, dict):
            err = data.get("error")
            if isinstance(err, dict) and err.get("message"):
                error_msg = f"Groq Error ({response.status_code}): {err['message']}"
            elif isinstance(data.get("message"), str):
                error_msg = f"Groq Error ({response.status_code}): {data['message']}"
    except Exception:
        pass
    raise RuntimeError(error_msg)


async def _iter_stream_tokens(response: httpx.Response) -> AsyncGenerator[str, None]:
    async for line in response.aiter_lines():
        if not line.startswith("data:"):
            continue
        data_str = line[5:].strip()
        if data_str == "[DONE]":
            break
        try:
            chunk = json.loads(data_str)
        except json.JSONDecodeError:
            logging.warning("Ignoring malformed Groq SSE data")
            continue
        choices = chunk.get("choices") or []
        if choices:
            content = choices[0].get("delta", {}).get("content")
            if isinstance(content, str) and content:
                yield content
