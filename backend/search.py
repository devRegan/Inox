import re
import logging
from typing import Any, Dict, List, Optional
import httpx

from config import TAVILY_API_KEY

TAVILY_SEARCH_URL = "https://api.tavily.com/search"

# Common triggers that indicate real-time web search is valuable
SEARCH_INTENT_PATTERNS = [
    r"\b(latest|current|news|today|recent|now|update|updates|live|price|stock)\b",
    r"\b(who is|who was|what is happening|what happened)\b",
    r"\b(release date|roadmap|version|changelog|patch)\b",
    r"\b(documentation|docs|api reference|github)\b",
    r"\b(weather|score|match|election|crypto)\b",
    r"\b(2025|2026)\b",
]


def should_trigger_search(query: str, manual_toggle: bool = False) -> bool:
    """Decide whether to execute real-time web search."""
    if manual_toggle:
        return True

    clean = query.strip().lower()
    for pattern in SEARCH_INTENT_PATTERNS:
        if re.search(pattern, clean, re.IGNORECASE):
            return True
    return False


async def execute_tavily_search(
    query: str, max_results: int = 5
) -> Dict[str, Any]:
    """Execute live web search via Tavily API and format structured sources."""
    if not TAVILY_API_KEY:
        return {
            "query": query,
            "answer": None,
            "results": [],
            "error": "Tavily API key not found in environment.",
        }

    payload = {
        "api_key": TAVILY_API_KEY,
        "query": query,
        "search_depth": "basic",
        "include_answer": True,
        "max_results": max(1, min(max_results, 8)),
    }

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                TAVILY_SEARCH_URL,
                json=payload,
                headers={"Content-Type": "application/json"},
            )
    except httpx.HTTPError as e:
        logging.warning("Tavily request failed: %s", e)
        return {
            "query": query,
            "answer": None,
            "results": [],
            "error": f"Search execution failed: {e}",
        }

    if response.status_code != 200:
        logging.warning("Tavily returned HTTP %s: %s", response.status_code, response.text[:1000])
        return {
            "query": query,
            "answer": None,
            "results": [],
            "error": f"Tavily returned status {response.status_code}.",
        }

    try:
        data = response.json()
    except ValueError as e:
        logging.error("Tavily returned invalid JSON: %s", e)
        return {
            "query": query,
            "answer": None,
            "results": [],
            "error": "Tavily returned an invalid response.",
        }
    results = []
    for item in data.get("results", []):
        results.append({
            "title": item.get("title", "Untitled Source"),
            "url": item.get("url", ""),
            "snippet": item.get("content", ""),
            "score": round(item.get("score", 0.0), 3),
        })
    return {
        "query": query,
        "answer": data.get("answer"),
        "results": results,
        "error": None,
    }


def format_search_context(search_data: Dict[str, Any]) -> str:
    """Format search results into a clean markdown block for LLM prompt context."""
    results = search_data.get("results", [])
    if not results:
        return ""

    context_lines = [
        "### REAL-TIME WEB SEARCH RESULTS (via Tavily):",
        f"Search Query: \"{search_data.get('query')}\"",
    ]

    answer = search_data.get("answer")
    if answer:
        context_lines.append(f"Direct Search Answer: {answer}")

    context_lines.append("\nLive Web Sources:")
    for idx, item in enumerate(results, start=1):
        context_lines.append(
            f"[{idx}] Title: {item['title']}\n"
            f"    URL: {item['url']}\n"
            f"    Snippet: {item['snippet']}\n"
        )

    context_lines.append(
        "INSTRUCTIONS FOR WEB RESULTS:\n"
        "- Synthesize these live facts accurately into your answer.\n"
        "- Include clickable markdown links in your response to cite the sources (e.g. [Title](URL))."
    )

    return "\n".join(context_lines)
