import asyncio
import base64
import binascii
import hmac
import json
import logging
import re
import secrets
import sqlite3
import sys
from contextlib import asynccontextmanager
from datetime import datetime
from pathlib import Path
from typing import Any, AsyncIterator, Dict, List, Literal, NamedTuple, Optional
from urllib.parse import quote

# Ensure backend directory is in sys.path so imports resolve from any execution context
BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
import httpx
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from config import (
    AVAILABLE_MODELS,
    DEFAULT_MODEL,
    FRONTEND_URL,
    SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY,
    SUPABASE_URL,
)
from database import db
from groq_client import (
    build_system_message,
    set_http_client as set_groq_http_client,
    stream_groq_completion,
)
from memory import auto_extract_and_learn, retrieve_relevant_memory_context
from pdf_export import build_document_pdf
from search import (
    execute_tavily_search,
    format_search_context,
    requested_image_count,
    set_http_client as set_search_http_client,
    should_trigger_image_search,
    should_trigger_search,
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    supabase_client = httpx.AsyncClient(
        timeout=8.0,
        limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
    )
    groq_client = httpx.AsyncClient(
        timeout=60.0,
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
    )
    search_client = httpx.AsyncClient(
        timeout=10.0,
        limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
    )
    db.set_http_client(supabase_client)
    set_groq_http_client(groq_client)
    set_search_http_client(search_client)
    app.state.supabase_http_client = supabase_client
    try:
        yield
    finally:
        db.set_http_client(None)
        set_groq_http_client(None)
        set_search_http_client(None)
        await asyncio.gather(
            supabase_client.aclose(),
            groq_client.aclose(),
            search_client.aclose(),
        )


app = FastAPI(
    title="Ionx AI Platform Backend",
    description="Backend API powering the Ionx AI Chatbot Workspace with Groq, Tavily, and Supabase.",
    version="1.0.0",
    lifespan=lifespan,
)
ALLOWED_FRONTEND_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}
if FRONTEND_URL:
    ALLOWED_FRONTEND_ORIGINS.add(FRONTEND_URL)
SESSION_TOKEN = secrets.token_urlsafe(32)
ACCOUNT_DELETE_CONFIRMATION = "Yes delete account"
PDF_REQUEST_ACTION_PATTERN = re.compile(
    r"\b(?:make|create|generate|write|prepare|turn|convert|export|download|"
    r"build|need|want|give|provide)\b.{0,100}\bpdf\b",
    re.IGNORECASE,
)
PDF_REQUEST_TOPIC_PATTERN = re.compile(
    r"\bpdf\b.{0,100}\b(?:about|on|from|based|using|please|for|of)\b",
    re.IGNORECASE,
)
PDF_CHAT_EXPLANATION_PATTERN = re.compile(
    r"\b(?:also|and)\s+(?:please\s+)?(?:explain|describe|summari[sz]e|tell me about)\b"
    r"|\b(?:explain|describe|summari[sz]e)\b.{0,60}\b(?:here|in (?:the )?chat|alongside|as well|too)\b",
    re.IGNORECASE,
)


def _is_pdf_generation_request(message: str) -> bool:
    return bool(
        PDF_REQUEST_ACTION_PATTERN.search(message)
        or PDF_REQUEST_TOPIC_PATTERN.search(message)
    )


def _is_pdf_only_request(message: str) -> bool:
    return _is_pdf_generation_request(message) and not PDF_CHAT_EXPLANATION_PATTERN.search(message)


def _document_title_from_content(content: str, fallback: str) -> str:
    heading = re.search(r"^\s*#\s+(.+?)\s*$", content, re.MULTILINE)
    if heading:
        return heading.group(1).strip()[:200]
    return fallback[:200]


async def _get_document_chat_history(chat_id: str) -> List[Dict[str, Any]]:
    messages = await db.get_messages(chat_id, limit=101)
    character_count = sum(len(str(message.get("content", ""))) for message in messages)
    while (
        messages
        and len(messages) >= 101
        and character_count < 48000
    ):
        oldest_created_at = messages[0].get("created_at")
        if not isinstance(oldest_created_at, str):
            break
        older_messages = await db.get_messages(
            chat_id,
            limit=101,
            before=oldest_created_at,
        )
        if (
            not older_messages
            or older_messages[-1].get("created_at", "") >= oldest_created_at
        ):
            break
        messages = older_messages + messages
        character_count += sum(
            len(str(message.get("content", ""))) for message in older_messages
        )

    while len(messages) > 1 and character_count > 60000:
        removed = messages.pop(0)
        character_count -= len(str(removed.get("content", "")))
    return messages

# Enable CORS for Next.js frontend (default port 3000 and any local port)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(ALLOWED_FRONTEND_ORIGINS),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-Supabase-Access-Token"],
    expose_headers=["Content-Disposition"],
)


class VerifiedSupabaseUser(NamedTuple):
    id: str
    email: str
    name: str


async def verify_supabase_access_token(
    access_token: str,
    client: Optional[httpx.AsyncClient] = None,
) -> VerifiedSupabaseUser:
    api_key = SUPABASE_PUBLISHABLE_KEY or SUPABASE_SECRET_KEY
    if not SUPABASE_URL or not api_key:
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication is not configured on the backend.",
        )

    try:
        if client is None:
            async with httpx.AsyncClient(timeout=5.0) as temporary_client:
                response = await temporary_client.get(
                    f"{SUPABASE_URL}/auth/v1/user",
                    headers={
                        "apikey": api_key,
                        "Authorization": f"Bearer {access_token}",
                    },
                )
        else:
            response = await client.get(
                f"{SUPABASE_URL}/auth/v1/user",
                headers={
                    "apikey": api_key,
                    "Authorization": f"Bearer {access_token}",
                },
                timeout=5.0,
            )
    except httpx.HTTPError as error:
        logging.warning("Could not verify Supabase access token: %s", error)
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication is temporarily unavailable.",
        ) from error

    if response.status_code in (401, 403):
        raise HTTPException(status_code=401, detail="Supabase session is invalid or expired.")
    if not response.is_success:
        logging.warning(
            "Supabase token verification returned status %s",
            response.status_code,
        )
        raise HTTPException(
            status_code=503,
            detail="Supabase authentication is temporarily unavailable.",
        )

    try:
        user = response.json()
    except ValueError as error:
        raise HTTPException(
            status_code=502,
            detail="Supabase returned an invalid authentication response.",
        ) from error

    user_id = user.get("id") if isinstance(user, dict) else None
    email = user.get("email") if isinstance(user, dict) else None
    metadata = user.get("user_metadata") if isinstance(user, dict) else None
    if not isinstance(user_id, str) or not user_id:
        raise HTTPException(
            status_code=401,
            detail="Supabase returned an invalid user identity.",
        )
    if not isinstance(email, str) or not email:
        raise HTTPException(
            status_code=401,
            detail="A verified email address is required for this workspace.",
        )
    name = None
    if isinstance(metadata, dict):
        for key in ("full_name", "name", "display_name"):
            candidate = metadata.get(key)
            if isinstance(candidate, str) and candidate.strip():
                name = candidate.strip()[:100]
                break
    if not name:
        name = email.partition("@")[0]
    return VerifiedSupabaseUser(id=user_id, email=email, name=name)


@app.middleware("http")
async def require_local_session(request: Request, call_next):
    if request.url.path == "/api/session" or request.method == "OPTIONS":
        return await call_next(request)
    if request.url.path.startswith("/api/"):
        authorization = request.headers.get("authorization", "")
        supplied_token = authorization.removeprefix("Bearer ").strip()
        if not hmac.compare_digest(supplied_token, SESSION_TOKEN):
            return JSONResponse(
                {"detail": "Local app session required"},
                status_code=401,
            )
        access_token = request.headers.get("x-supabase-access-token", "")
        if not access_token:
            return JSONResponse(
                {"detail": "Supabase sign-in required"},
                status_code=401,
            )
        try:
            user = await verify_supabase_access_token(
                access_token,
                getattr(request.app.state, "supabase_http_client", None),
            )
            request.state.user_email = user.email
            request.state.user_id = user.id
            request.state.user_name = user.name
        except HTTPException as error:
            return JSONResponse(
                {"detail": error.detail},
                status_code=error.status_code,
            )
    return await call_next(request)


# ----------------- Request Models -----------------


class UpdateChatRequest(BaseModel):
    title: Optional[str] = Field(None, max_length=200)
    is_pinned: Optional[bool] = None
    model: Optional[str] = None

    @field_validator("model")
    @classmethod
    def validate_model(cls, model: Optional[str]) -> Optional[str]:
        if model is not None and model not in {item["id"] for item in AVAILABLE_MODELS}:
            raise ValueError("Unsupported model")
        return model


class TemporaryChatMessage(BaseModel):
    id: Optional[str] = None
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=32000)


class SavedTemporaryChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=32000)
    sources: List[Dict[str, Any]] = Field(default_factory=list, max_length=100)
    metadata: Dict[str, Any] = Field(default_factory=dict)


class ChatStreamRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=32000, description="User message prompt")
    chat_id: Optional[str] = Field(None, description="Existing chat ID or None to start new")
    temporary: bool = False
    history: List[TemporaryChatMessage] = Field(default_factory=list, max_length=20)
    model: Optional[str] = DEFAULT_MODEL
    enable_web_search: Optional[bool] = True
    enable_memory: Optional[bool] = True
    image_data: Optional[str] = Field(None, max_length=7_000_000)
    image_name: Optional[str] = Field(None, max_length=255)
    retry_message_id: Optional[str] = None

    @field_validator("model")
    @classmethod
    def validate_model(cls, model: Optional[str]) -> Optional[str]:
        if model is not None and model not in {item["id"] for item in AVAILABLE_MODELS}:
            raise ValueError("Unsupported model")
        return model

    @field_validator("image_data")
    @classmethod
    def validate_image_data(cls, image_data: Optional[str]) -> Optional[str]:
        if image_data is None:
            return None
        prefix, separator, encoded = image_data.partition(",")
        allowed_prefixes = {
            "data:image/jpeg;base64",
            "data:image/png;base64",
            "data:image/webp;base64",
        }
        if not separator or prefix not in allowed_prefixes or not encoded:
            raise ValueError("Image must be a base64-encoded PNG, JPEG, or WebP data URL")
        try:
            decoded = base64.b64decode(encoded, validate=True)
        except (binascii.Error, ValueError) as error:
            raise ValueError("Image data is not valid base64") from error
        if len(decoded) > 5 * 1024 * 1024:
            raise ValueError("Image must be 5 MB or smaller")
        signatures = {
            "data:image/jpeg;base64": lambda: decoded.startswith(b"\xff\xd8\xff"),
            "data:image/png;base64": lambda: decoded.startswith(b"\x89PNG\r\n\x1a\n"),
            "data:image/webp;base64": lambda: (
                len(decoded) >= 12 and decoded.startswith(b"RIFF") and decoded[8:12] == b"WEBP"
            ),
        }
        if not signatures[prefix]():
            raise ValueError("Image content does not match its declared format")
        return image_data


class DeleteAccountRequest(BaseModel):
    confirmation: Literal["Yes delete account"]


class SaveTemporaryChatRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    model: str
    messages: List[SavedTemporaryChatMessage] = Field(..., min_length=1, max_length=500)

    @field_validator("model")
    @classmethod
    def validate_model(cls, model: str) -> str:
        if model not in {item["id"] for item in AVAILABLE_MODELS}:
            raise ValueError("Unsupported model")
        return model


class GenerateDocumentRequest(BaseModel):
    prompt: str = Field(..., min_length=3, max_length=12000)
    model: str = DEFAULT_MODEL

    @field_validator("prompt")
    @classmethod
    def validate_prompt(cls, prompt: str) -> str:
        prompt = prompt.strip()
        if len(prompt) < 3:
            raise ValueError("Describe the document you want to create")
        return prompt

    @field_validator("model")
    @classmethod
    def validate_model(cls, model: str) -> str:
        if model not in {item["id"] for item in AVAILABLE_MODELS}:
            raise ValueError("Unsupported model")
        return model


class CreateDocumentPdfRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=50000)

    @field_validator("title", "content")
    @classmethod
    def validate_nonblank_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("This field must not be blank")
        return value


# ----------------- Status & Models Endpoints -----------------


@app.get("/api/session")
async def create_local_session(request: Request):
    if request.headers.get("origin") not in ALLOWED_FRONTEND_ORIGINS:
        raise HTTPException(status_code=403, detail="Frontend origin not allowed")
    return {"token": SESSION_TOKEN}


@app.get("/api/health")
async def health_check(request: Request):
    supabase_status = await db.verify_supabase_tables()
    return {
        "status": "healthy",
        "service": "Ionx AI Platform",
        "user_email": request.state.user_email,
        "default_model": DEFAULT_MODEL,
        "supabase": supabase_status,
    }


@app.get("/api/supabase/status")
async def get_supabase_status():
    return await db.verify_supabase_tables(force=True)


@app.get("/api/models")
async def get_models():
    return {
        "default": DEFAULT_MODEL,
        "models": AVAILABLE_MODELS,
    }


@app.delete("/api/account")
async def delete_account(payload: DeleteAccountRequest, request: Request):
    if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
        raise HTTPException(
            status_code=503,
            detail="Account deletion is not configured. Set the Supabase secret key on the backend.",
        )

    user_id = request.state.user_id
    user_email = request.state.user_email
    storage_url = f"{SUPABASE_URL}/storage/v1/object/profile-photos"
    storage_path = f"{quote(user_id, safe='')}/avatar"
    admin_headers = {
        "apikey": SUPABASE_SECRET_KEY,
        "Authorization": f"******",
        "Content-Type": "application/json",
    }

    try:
        async with db._http_client(timeout=10.0) as client:
            storage_response = await client.request(
                "DELETE",
                storage_url,
                headers=admin_headers,
                json={"prefixes": [storage_path]},
            )
            if storage_response.status_code not in (200, 204, 404):
                logging.error(
                    "Supabase profile photo deletion failed with status %s",
                    storage_response.status_code,
                )
                raise HTTPException(
                    status_code=502,
                    detail="Could not remove your stored profile photo. Your account was not deleted.",
                )

            response = await client.delete(
                f"{SUPABASE_URL}/auth/v1/admin/users/{quote(user_id, safe='')}",
                headers=admin_headers,
            )
    except httpx.HTTPError as error:
        logging.warning("Supabase account deletion request failed: %s", error)
        raise HTTPException(
            status_code=503,
            detail="Supabase is temporarily unavailable. Your account was not deleted.",
        ) from error

    if response.status_code not in (200, 204):
        logging.error(
            "Supabase account deletion returned status %s",
            response.status_code,
        )
        raise HTTPException(
            status_code=502,
            detail="Supabase could not delete your account. Please try again.",
        )

    try:
        await db.delete_local_user_data(user_email)
    except sqlite3.Error as error:
        logging.exception("Local fallback cleanup failed after account deletion")
        raise HTTPException(
            status_code=500,
            detail="Your Supabase account was deleted, but local fallback data cleanup failed.",
        ) from error

    return {"success": True}


# ----------------- Chats Endpoints -----------------


@app.get("/api/chats")
async def list_chats(request: Request):
    chats = await db.get_chats(user_email=request.state.user_email)
    return {"chats": chats}


@app.post("/api/chats/save-temporary")
async def save_temporary_chat(payload: SaveTemporaryChatRequest, request: Request):
    chat = await db.create_chat(
        title=payload.title,
        model=payload.model,
        user_email=request.state.user_email,
    )
    saved_messages = []
    try:
        for message in payload.messages:
            saved_messages.append(
                await db.add_message(
                    chat_id=chat["id"],
                    role=message.role,
                    content=message.content,
                    sources=message.sources,
                    metadata=message.metadata,
                )
            )
    except Exception as error:
        deleted = await db.delete_chat(chat["id"], user_email=request.state.user_email)
        if not deleted:
            logging.error("Could not clean up partially saved temporary chat %s", chat["id"])
        raise HTTPException(
            status_code=500,
            detail="Could not save the temporary chat. Please try again.",
        ) from error
    return {"chat": chat, "messages": saved_messages}


@app.get("/api/chats/{chat_id}")
async def get_chat_details(chat_id: str, request: Request):
    chat = await db.get_chat(chat_id, user_email=request.state.user_email)
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    page = await db.get_messages(chat_id, limit=101)
    return {
        "chat": chat,
        "messages": page[-100:],
        "has_more": len(page) > 100,
    }


@app.get("/api/chats/{chat_id}/messages")
async def get_older_chat_messages(
    chat_id: str,
    request: Request,
    before: datetime,
    limit: int = 100,
):
    chat = await db.get_chat(chat_id, user_email=request.state.user_email)
    if not chat:
        raise HTTPException(status_code=404, detail="Chat not found")
    page = await db.get_messages(
        chat_id,
        limit=min(max(limit, 1), 100) + 1,
        before=before.isoformat(),
    )
    return {
        "messages": page[-100:],
        "has_more": len(page) > 100,
    }


@app.post("/api/documents/generate")
async def generate_document(payload: GenerateDocumentRequest):
    generated_content: List[str] = []
    content_length = 0
    messages = [
        {
            "role": "system",
            "content": build_system_message(
                model=payload.model,
                task_instruction=(
                    "You are a professional document writer. Create the complete "
                    "document requested by the user. Return only the finished document "
                    "in polished, well-structured Markdown, beginning with a clear title "
                    "heading. For essays, use a clear thesis, an introduction, logically "
                    "titled body sections, and a conclusion. Keep paragraphs readable, "
                    "use lists only when they improve clarity, and use bold emphasis "
                    "selectively for key terms or takeaways. Do not include conversational "
                    "preambles or claim unsupported facts. Use placeholders when the user "
                    "has not supplied necessary specifics."
                ),
            ),
        },
        {"role": "user", "content": payload.prompt.strip()},
    ]
    try:
        async for token in stream_groq_completion(
            messages=messages,
            model=payload.model,
            temperature=0.5,
            max_tokens=6000,
        ):
            content_length += len(token)
            if content_length > 50000:
                raise HTTPException(
                    status_code=502,
                    detail="Generated document exceeded the supported size. Try a shorter prompt.",
                )
            generated_content.append(token)
    except RuntimeError as error:
        logging.warning("Document generation failed: %s", error)
        raise HTTPException(
            status_code=502,
            detail="The AI service could not generate the document. Please try again.",
        ) from error
    except httpx.HTTPError as error:
        logging.warning("Document generation request failed: %s", error)
        raise HTTPException(
            status_code=502,
            detail="Could not reach the AI service. Please try again.",
        ) from error

    content = "".join(generated_content).strip()
    if not content:
        raise HTTPException(
            status_code=502,
            detail="The AI service returned an empty document. Please try again.",
        )
    return {"content": content}


@app.post("/api/documents/pdf")
async def download_document_pdf(payload: CreateDocumentPdfRequest):
    pdf_content = await run_in_threadpool(
        build_document_pdf, payload.title.strip(), payload.content
    )
    safe_title = re.sub(r"[^A-Za-z0-9._-]+", "-", payload.title)
    safe_title = safe_title.strip("-._")[:80] or "document"
    filename = f"{safe_title}.pdf"
    encoded_filename = quote(filename, safe="")
    return StreamingResponse(
        iter([pdf_content]),
        media_type="application/pdf",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{filename}"; filename*=UTF-8\'\'{encoded_filename}'
            )
        },
    )


@app.patch("/api/chats/{chat_id}")
async def update_chat_details(
    chat_id: str, payload: UpdateChatRequest, request: Request
):
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updated = await db.update_chat(
        chat_id, updates, user_email=request.state.user_email
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Chat not found")
    return updated


@app.delete("/api/chats/{chat_id}")
async def delete_chat_session(chat_id: str, request: Request):
    success = await db.delete_chat(chat_id, user_email=request.state.user_email)
    if not success:
        raise HTTPException(status_code=404, detail="Chat not found")
    return {"success": success}


# ----------------- Global Message Search -----------------


@app.get("/api/search")
async def search_messages(q: str, request: Request):
    if not q.strip():
        return {"results": []}
    results = await db.search_cross_chat_history(
        query=q, user_email=request.state.user_email, limit=15
    )
    return {"results": results}


# ----------------- Streaming Chat Completion Endpoint -----------------


@app.post("/api/chat/stream")
async def stream_chat(payload: ChatStreamRequest, request: Request):
    """Real-time SSE streaming endpoint integrating Groq, Tavily, and Supabase memory."""
    user_email = request.state.user_email

    async def generate_events():
        chat_id = payload.chat_id or ("temporary-chat" if payload.temporary else None)
        created_new_chat = False
        retry_message_id = payload.retry_message_id
        user_message_id: Optional[str] = None
        pdf_request = _is_pdf_generation_request(payload.message)
        pdf_only_request = pdf_request and _is_pdf_only_request(payload.message)

        if retry_message_id and payload.image_data:
            yield f"data: {json.dumps({'type': 'error', 'message': 'Image attachments cannot be retried after they are sent; attach the image again in a new message.'})}\n\n"
            return

        # 1. Initialize or find chat
        if payload.temporary:
            if retry_message_id and not any(
                message.id == retry_message_id and message.role == "assistant"
                for message in payload.history
            ):
                yield f"data: {json.dumps({'type': 'error', 'message': 'This response can no longer be retried.'})}\n\n"
                return
        elif not chat_id:
            chat = await db.create_chat(
                title="New Conversation",
                model=payload.model or DEFAULT_MODEL,
                user_email=user_email,
            )
            chat_id = chat["id"]
            created_new_chat = True
            yield f"data: {json.dumps({'type': 'chat_created', 'chat': chat})}\n\n"
        else:
            existing_chat = await db.get_chat(chat_id, user_email=user_email)
            if not existing_chat:
                yield f"data: {json.dumps({'type': 'error', 'message': 'Chat not found.'})}\n\n"
                return
            if payload.model and payload.model != existing_chat.get("model"):
                await db.update_chat(
                    chat_id, {"model": payload.model}, user_email=user_email
                )
                existing_chat["model"] = payload.model

        if retry_message_id and not payload.temporary:
            existing_messages = await db.get_messages(chat_id)
            if (
                len(existing_messages) < 2
                or existing_messages[-1].get("id") != retry_message_id
                or existing_messages[-1].get("role") != "assistant"
                or existing_messages[-2].get("role") != "user"
                or existing_messages[-2].get("content") != payload.message
            ):
                yield f"data: {json.dumps({'type': 'error', 'message': 'This response can no longer be retried.'})}\n\n"
                return

        if pdf_only_request:
            yield f"data: {json.dumps({'type': 'document_mode', 'pdf_only': True})}\n\n"

        # Retrieve history before saving this message so it cannot be recalled as past context.
        memory_context_str = ""
        if payload.enable_memory:
            yield f"data: {json.dumps({'type': 'status', 'stage': 'memory', 'detail': 'Accessing Supabase cross-chat memory...'})}\n\n"
            mem_data = await retrieve_relevant_memory_context(
                query=payload.message,
                user_email=user_email,
                exclude_chat_id=chat_id if retry_message_id else None,
            )
            if mem_data["has_context"]:
                memory_context_str = mem_data["formatted_context"]
                m_cnt = mem_data["memories_count"]
                p_cnt = mem_data["past_messages_count"]
                yield f"data: {json.dumps({'type': 'status', 'stage': 'memory_loaded', 'detail': f'Injected {m_cnt} memories & {p_cnt} past chat excerpts'})}\n\n"

        # Save the user message after memory lookup.
        if not retry_message_id and not payload.temporary:
            saved_user_content = payload.message
            image_metadata: Dict[str, Any] = {}
            if payload.image_data:
                safe_image_name = (payload.image_name or "uploaded image").replace("\n", " ")[:255]
                saved_user_content = f"{payload.message}\n\n[Image attached: {safe_image_name}]"
                image_metadata = {
                    "attachment": {
                        "name": safe_image_name,
                        "type": payload.image_data.partition(";")[0].removeprefix("data:"),
                    }
                }
            user_msg = await db.add_message(
                chat_id=chat_id,
                role="user",
                content=saved_user_content,
                metadata=image_metadata,
            )
            user_message_id = user_msg["id"]
            yield f"data: {json.dumps({'type': 'user_message_saved', 'message': user_msg})}\n\n"

        # Search is automatic for detected current-information queries, or explicit via toggle.
        sources_list: List[Dict[str, Any]] = []
        search_context_str = ""
        image_search_requested = should_trigger_image_search(payload.message)
        image_result_limit = requested_image_count(payload.message)
        should_search = should_trigger_search(
            payload.message, manual_toggle=bool(payload.enable_web_search)
        )

        if should_search:
            yield f"data: {json.dumps({'type': 'status', 'stage': 'search', 'detail': f'Searching live web via Tavily...'})}\n\n"
            search_data = await execute_tavily_search(
                payload.message,
                max_results=5,
                include_images=image_search_requested,
            )
            sources_list = search_data.get("results", [])
            image_sources = (search_data.get("images") or [])[:image_result_limit]
            search_data["images"] = image_sources
            sources_list.extend(image_sources)
            search_context_str = format_search_context(search_data)
            if search_data.get("error"):
                yield f"data: {json.dumps({'type': 'warning', 'message': search_data['error']})}\n\n"

            if sources_list:
                yield f"data: {json.dumps({'type': 'sources', 'sources': sources_list})}\n\n"
                result_detail = (
                    f"Found {len(image_sources)} images and {len(sources_list) - len(image_sources)} live citations"
                    if image_search_requested
                    else f"Found {len(sources_list)} live citations"
                )
                yield f"data: {json.dumps({'type': 'status', 'stage': 'search_completed', 'detail': result_detail})}\n\n"

        # Build conversation history for Groq
        if payload.temporary:
            history_msgs = [message.model_dump() for message in payload.history]
            if retry_message_id:
                retry_index = next(
                    (
                        index
                        for index, message in enumerate(history_msgs)
                        if message.get("id") == retry_message_id
                        and message.get("role") == "assistant"
                    ),
                    -1,
                )
                if (
                    retry_index > 0
                    and history_msgs[retry_index - 1].get("role") == "user"
                    and history_msgs[retry_index - 1].get("content") == payload.message
                ):
                    history_msgs.pop(retry_index)
                    history_msgs.pop(retry_index - 1)
                elif retry_index >= 0:
                    history_msgs.pop(retry_index)
        else:
            history_msgs = (
                await _get_document_chat_history(chat_id)
                if pdf_request
                else await db.get_messages(chat_id, limit=20)
            )
        llm_messages: List[Dict[str, Any]] = []

        chat_obj = (
            None
            if payload.temporary
            else await db.get_chat(chat_id, user_email=user_email)
        )
        chosen_model = (
            "qwen/qwen3.8-27b"
            if payload.image_data
            else (chat_obj or {}).get("model") or payload.model or DEFAULT_MODEL
        )
        task_instruction = ""
        if pdf_request:
            task_instruction = (
                "The user requested a downloadable PDF. Write the finished document "
                "itself in polished Markdown with a clear title heading. Use the "
                "conversation history as source context, but focus only on the topic "
                "or scope requested in the latest message; do not combine unrelated "
                "topics from this chat. If the user refers to the conversation "
                "generally, synthesize its relevant themes. Do not add a conversational "
                "preamble, separate summary, or instructions about exporting the "
                "document. Render requested charts as fenced Mermaid pie or "
                "xychart-beta diagrams, and format data in Markdown tables."
            )
        system_instruction = build_system_message(
            user_name=request.state.user_name,
            memory_context=memory_context_str if payload.enable_memory else None,
            search_context=search_context_str,
            task_instruction=task_instruction or None,
            model=chosen_model,
        )
        llm_messages.append({"role": "system", "content": system_instruction})

        context_history = history_msgs if pdf_request else history_msgs[-20:]
        for msg in context_history:
            if msg.get("id") == retry_message_id:
                continue
            role = msg.get("role")
            if role in ("user", "assistant"):
                message_content: Any = msg.get("content", "")
                if payload.image_data and role == "user" and msg.get("id") == user_message_id:
                    message_content = [
                        {"type": "text", "text": payload.message},
                        {
                            "type": "image_url",
                            "image_url": {"url": payload.image_data},
                        },
                    ]
                llm_messages.append({
                    "role": role,
                    "content": message_content,
                })

        if payload.temporary:
            current_content: Any = payload.message
            if payload.image_data:
                current_content = [
                    {"type": "text", "text": payload.message},
                    {
                        "type": "image_url",
                        "image_url": {"url": payload.image_data},
                    },
                ]
            llm_messages.append({"role": "user", "content": current_content})

        # 6. Stream completion from Groq API
        yield f"data: {json.dumps({'type': 'status', 'stage': 'generating', 'detail': 'Generating response with Groq...'})}\n\n"

        full_assistant_reply: List[str] = []
        try:
            async for token in stream_groq_completion(
                messages=llm_messages,
                model=chosen_model,
            ):
                full_assistant_reply.append(token)
                yield f"data: {json.dumps({'type': 'token', 'token': token})}\n\n"
        except Exception as exc:
            logging.exception("Groq stream failed")
            yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"
            return

        completed_text = "".join(full_assistant_reply)
        if not completed_text.strip():
            yield f"data: {json.dumps({'type': 'error', 'message': 'The model returned an empty response.'})}\n\n"
            return

        document_metadata: Dict[str, Any] = {}
        if pdf_request:
            document_metadata = {
                "document_pdf": True,
                "document_pdf_only": pdf_only_request,
                "document_title": _document_title_from_content(
                    completed_text, "Chat document"
                ),
            }

        # 7. Persist assistant message in database
        saved_msg = None
        if not payload.temporary:
            saved_msg = await db.add_message(
                chat_id=chat_id,
                role="assistant",
                content=completed_text,
                sources=sources_list,
                metadata={
                    "model": chosen_model,
                    "has_search": bool(sources_list),
                    **document_metadata,
                },
            )
        if retry_message_id and not payload.temporary:
            await db.delete_message(
                retry_message_id,
                chat_id,
                user_email=user_email,
            )

        # 8. Background continuous learning: extract facts & insights into memories
        if not payload.temporary and payload.enable_memory:
            task = asyncio.create_task(
                auto_extract_and_learn(
                    user_message=payload.message,
                    assistant_message=completed_text,
                    chat_id=chat_id,
                    user_email=user_email,
                )
            )
            task.add_done_callback(_report_background_task_error)

        # 9. Generate a title after the first complete exchange.
        if not payload.temporary:
            chat_obj = await db.get_chat(chat_id, user_email=user_email)
        chat_title = chat_obj.get("title", "New Conversation") if chat_obj else "New Conversation"
        if created_new_chat and chat_title == "New Conversation":
            fallback_title = " ".join(payload.message.strip().split())
            fallback_title = fallback_title[:35] + ("..." if len(fallback_title) > 35 else "")
            generated_title = ""
            try:
                title_tokens: List[str] = []
                async for token in stream_groq_completion(
                    messages=[
                        {
                            "role": "system",
                            "content": (
                                "Write a concise conversation title of at most 8 words. "
                                "Return only the title, with no quotes or punctuation at the end."
                            ),
                        },
                        {
                            "role": "user",
                            "content": (
                                f"First message: {payload.message[:600]}\n"
                                f"Assistant response: {completed_text[:600]}"
                            ),
                        },
                    ],
                    model="openai/gpt-oss-20b",
                    temperature=0.2,
                    max_tokens=32,
                ):
                    title_tokens.append(token)
                generated_title = " ".join("".join(title_tokens).split())
                generated_title = generated_title.strip("\"'` ")
                if generated_title.lower().startswith("title:"):
                    generated_title = generated_title[6:].strip()
                generated_title = generated_title[:80].strip()
            except Exception:
                logging.exception("Could not generate a chat title; using the first message.")

            title_candidate = generated_title or fallback_title or "New Conversation"
            try:
                updated_chat = await db.update_chat(
                    chat_id,
                    {"title": title_candidate},
                    user_email=user_email,
                )
                if updated_chat:
                    chat_obj = updated_chat
                    chat_title = updated_chat.get("title", title_candidate)
                else:
                    logging.warning("Could not persist generated title for chat %s", chat_id)
            except Exception:
                logging.exception("Could not persist generated title for chat %s", chat_id)

        done_event = {
            "type": "done",
            "chat_id": chat_id,
            "message_id": saved_msg["id"] if saved_msg else None,
            "title": chat_title,
            "metadata": document_metadata,
        }
        yield f"data: {json.dumps(done_event)}\n\n"

    async def event_generator():
        try:
            async for event in generate_events():
                yield event
        except Exception as exc:
            import logging

            logging.exception("Chat stream failed")
            yield f"data: {json.dumps({'type': 'error', 'message': str(exc)})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


def _report_background_task_error(task: asyncio.Task) -> None:
    import logging

    if task.cancelled():
        return
    error = task.exception()
    if error:
        logging.error(
            "Background memory learning failed",
            exc_info=(type(error), error, error.__traceback__),
        )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
