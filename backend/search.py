import re
import logging
from typing import Any, Dict, List, Optional
from urllib.parse import urlsplit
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

IMAGE_INTENT_PATTERNS = [
    r"\b(?:show|display|find|search for|give me|fetch|see)\b.{0,60}\b(?:images?|iamges?|pictures?|photos?|photographs?)\b",
    r"\b(?:images?|iamges?|pictures?|photos?|photographs?)\b.{0,60}\b(?:of|for|from|show)\b",
    r"\bwhat does\b.{0,80}\blook like\b",
]
IMAGE_COUNT_WORDS = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
}
IMAGE_TERMS = r"images?|iamges?|iamge|pictures?|photos?|photographs?"
MAX_IMAGE_RESULTS = 8


def should_trigger_image_search(query: str) -> bool:
    """Detect explicit requests to see images in a prompt."""
    clean = query.strip().lower()
    return any(re.search(pattern, clean, re.IGNORECASE) for pattern in IMAGE_INTENT_PATTERNS)


def requested_image_count(query: str) -> int:
    """Return the requested image count, defaulting to one and capping at eight."""
    clean = query.strip().lower()
    count_pattern = re.compile(
        rf"\b(?P<count>\d+|one|two|three|four|five|six|seven|eight|a couple of|a pair of)"
        rf"\s+(?:{IMAGE_TERMS})\b"
    )
    match = count_pattern.search(clean)
    if not match:
        return 1

    count_text = match.group("count")
    if count_text == "a couple of" or count_text == "a pair of":
        return 2
    if count_text.isdigit():
        return max(1, min(int(count_text), MAX_IMAGE_RESULTS))
    return IMAGE_COUNT_WORDS[count_text]


def should_trigger_search(query: str, manual_toggle: bool = False) -> bool:
    """Decide whether to execute real-time web search."""
    if manual_toggle or should_trigger_image_search(query):
        return True

    clean = query.strip().lower()
    for pattern in SEARCH_INTENT_PATTERNS:
        if re.search(pattern, clean, re.IGNORECASE):
            return True
    return False


async def execute_tavily_search(
    query: str, max_results: int = 5, include_images: bool = False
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
        "include_images": include_images,
        "include_image_descriptions": include_images,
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
    images = []
    if include_images:
        image_items = data.get("images") or []
        for item in image_items:
            image_url = item.get("url") if isinstance(item, dict) else item
            if not isinstance(image_url, str):
                continue
            parsed_url = urlsplit(image_url)
            if parsed_url.scheme != "https" or not parsed_url.netloc:
                continue
            description = item.get("description", "") if isinstance(item, dict) else ""
            if not isinstance(description, str):
                description = ""
            images.append({
                "title": description or "Web image result",
                "url": image_url,
                "snippet": description,
                "kind": "image",
            })
    return {
        "query": query,
        "answer": data.get("answer"),
        "results": results,
        "images": images,
        "error": None,
    }


def format_search_context(search_data: Dict[str, Any]) -> str:
    """Format search results into a clean markdown block for LLM prompt context."""
    results = search_data.get("results", [])
    images = search_data.get("images") or []
    if not results and not images:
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

    if images:
        context_lines.append("\nImage results available to display in the chat:")
        for idx, item in enumerate(images, start=1):
            context_lines.append(
                f"[{idx}] Image URL: {item['url']}\n"
                f"    Description: {item.get('snippet') or item.get('title', '')}\n"
            )
        context_lines.append(
            "The chat will display these image results inline. Refer to them naturally; "
            "do not invent details that are not visible or supported by the search results."
        )

    context_lines.append(
        "INSTRUCTIONS FOR WEB RESULTS:\n"
        "- Synthesize these live facts accurately into your answer.\n"
        "- Include clickable markdown links in your response to cite the sources (e.g. [Title](URL))."
    )

    return "\n".join(context_lines)
