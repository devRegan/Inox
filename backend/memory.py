import re
from typing import Any, Dict, List
from database import db


async def retrieve_relevant_memory_context(
    query: str,
    user_email: str = "reganddev@gmail.com",
    limit: int = 5,
    exclude_chat_id: str | None = None,
) -> Dict[str, Any]:
    """Retrieve memories and relevant past messages across all conversations for the user."""
    # 1. Fetch persistent memories
    all_memories = await db.get_all_memories(user_email=user_email)

    relevant_memories = []
    stop_words = {"about", "after", "again", "also", "and", "are", "can", "for", "from", "how", "into", "that", "the", "this", "what", "when", "where", "with", "you"}
    query_tokens = [
        word.lower()
        for word in re.findall(r"\w+", query)
        if len(word) > 2 and word.lower() not in stop_words
    ]

    for mem in all_memories:
        text = str(mem.get("memory_text") or "").lower()
        score = 0
        for token in query_tokens:
            if re.search(rf"\b{re.escape(token)}\b", text):
                score += 1
        # Always include high-importance user preferences or facts if small list
        if score > 0 or (len(all_memories) <= 3 and not query_tokens):
            relevant_memories.append((score, mem))

    relevant_memories.sort(
        key=lambda item: (
            item[0],
            float(item[1].get("importance_weight") or 0),
            str(item[1].get("created_at") or ""),
        ),
        reverse=True,
    )
    top_memories = [m[1] for m in relevant_memories[:limit]]

    # 2. Search past chat messages for context
    past_messages = await db.search_cross_chat_history(
        query=query,
        user_email=user_email,
        limit=4,
        exclude_chat_id=exclude_chat_id,
    )

    formatted_context_parts = []

    if top_memories:
        formatted_context_parts.append("#### Learned User Facts & Persistent Memories:")
        for m in top_memories:
            formatted_context_parts.append(
                f"- [{m.get('category', 'fact')}] {m.get('memory_text')}"
            )

    if past_messages:
        formatted_context_parts.append("\n#### Excerpts From Past Conversations:")
        for msg in past_messages:
            formatted_context_parts.append(
                f"- [Chat: {msg.get('chat_title', 'Previous Chat')}] {str(msg.get('role') or 'user').upper()}: {str(msg.get('content') or '')[:180]}..."
            )

    full_context_str = "\n".join(formatted_context_parts)

    return {
        "has_context": bool(top_memories or past_messages),
        "formatted_context": full_context_str,
        "memories_count": len(top_memories),
        "past_messages_count": len(past_messages),
    }


async def auto_extract_and_learn(
    user_message: str,
    assistant_message: str,
    chat_id: str,
    user_email: str = "reganddev@gmail.com",
):
    """Detects and saves key user facts, preferences, and project definitions to Supabase memories."""
    patterns = [
        (r"\b(?:i prefer|i like|always use|my preference is)\s+([^.!?\r\n]{1,240})", "preference"),
        (r"\b(?:my name is|i am|call me)\s+([^.!?\r\n]{1,240})", "user_fact"),
        (r"\b(?:i'm building|i am building|my project is|our project is)\s+([^.!?\r\n]{1,240})", "project_context"),
        (r"\b(?:remember that|note that|keep in mind that)\s+([^.!?\r\n]{1,240})", "user_fact"),
        (r"\b(?:we use|our stack is|the tech stack is)\s+([^.!?\r\n]{1,240})", "technical_knowledge"),
    ]

    seen = set()
    existing_texts: set[str] = set()
    loaded_existing = False
    disallowed_first_words = {
        "trying", "working", "going", "looking", "wondering",
        "thinking", "hoping", "asking", "confused", "tired",
        "ready", "done", "here", "sorry", "glad", "happy",
        "not", "unsure", "able", "unable", "just", "also"
    }

    for pattern, category in patterns:
        for match in re.finditer(pattern, user_message, re.IGNORECASE):
            extracted_fact = match.group(1).strip(" \t,;:")
            key = extracted_fact.casefold()
            words = key.split()
            if len(extracted_fact) < 4 or key in seen:
                continue
            if category == "user_fact" and words and words[0] in disallowed_first_words:
                continue
            seen.add(key)
            if not loaded_existing:
                existing = await db.get_all_memories(user_email=user_email)
                existing_texts = {
                    str(memory.get("memory_text", "")).casefold()
                    for memory in existing
                }
                loaded_existing = True
            if key in existing_texts:
                continue
            await db.add_memory(
                memory_text=extracted_fact,
                category=category,
                chat_id=chat_id,
                user_email=user_email,
            )
            existing_texts.add(key)
