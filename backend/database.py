import asyncio
import json
import logging
import sqlite3
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator, Callable, Dict, List, Optional, TypeVar
from urllib.parse import quote
import httpx

from config import (
    BASE_DIR,
    DEFAULT_MODEL,
    DEFAULT_USER_EMAIL,
    SUPABASE_PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY,
    SUPABASE_URL,
)

LOCAL_DB_PATH = BASE_DIR / "ionx_local.db"
Result = TypeVar("Result")


class DatabaseService:
    def __init__(self):
        self.supabase_url = SUPABASE_URL
        # Prefer secret key for full backend read/write, fallback to publishable
        self.api_key = SUPABASE_SECRET_KEY or SUPABASE_PUBLISHABLE_KEY
        self.headers = {
            "apikey": self.api_key,
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Prefer": "return=representation",
        }
        self.supabase_ready = False
        self._status_checked_at = 0.0
        self._status_details: Dict[str, Any] = {}
        self._status_lock = asyncio.Lock()
        self._local_migration_done = False
        self._shared_http_client: Optional[httpx.AsyncClient] = None
        self._init_local_db()

    def set_http_client(self, client: Optional[httpx.AsyncClient]) -> None:
        self._shared_http_client = client

    @asynccontextmanager
    async def _http_client(self, timeout: float) -> AsyncIterator[httpx.AsyncClient]:
        if self._shared_http_client is not None:
            yield self._shared_http_client
            return
        async with httpx.AsyncClient(timeout=timeout) as client:
            yield client

    def _init_local_db(self):
        """Initializes local SQLite database as an immediate fallback if Supabase tables are not yet migrated."""
        conn = sqlite3.connect(LOCAL_DB_PATH)
        cursor = conn.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS chats (
                id TEXT PRIMARY KEY,
                user_email TEXT,
                title TEXT,
                model TEXT,
                is_pinned INTEGER DEFAULT 0,
                system_prompt TEXT DEFAULT '',
                metadata TEXT DEFAULT '{}',
                created_at TEXT,
                updated_at TEXT
            )
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS messages (
                id TEXT PRIMARY KEY,
                chat_id TEXT,
                role TEXT,
                content TEXT,
                sources TEXT DEFAULT '[]',
                metadata TEXT DEFAULT '{}',
                created_at TEXT,
                FOREIGN KEY (chat_id) REFERENCES chats (id) ON DELETE CASCADE
            )
        """)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS memories (
                id TEXT PRIMARY KEY,
                user_email TEXT,
                chat_id TEXT,
                category TEXT,
                memory_text TEXT,
                importance_weight REAL DEFAULT 1.0,
                created_at TEXT,
                updated_at TEXT
            )
        """)
        cursor.execute(
            """CREATE INDEX IF NOT EXISTS idx_local_chats_user_pinned_updated
               ON chats (user_email, is_pinned DESC, updated_at DESC)"""
        )
        cursor.execute(
            """CREATE INDEX IF NOT EXISTS idx_local_messages_chat_created
               ON messages (chat_id, created_at DESC, id DESC)"""
        )
        cursor.execute(
            """CREATE INDEX IF NOT EXISTS idx_local_memories_user_created
               ON memories (user_email, created_at DESC)"""
        )
        conn.commit()
        conn.close()

    async def verify_supabase_tables(self) -> Dict[str, Any]:
        """Check cloud tables and migrate any SQLite-only records once."""
        async with self._status_lock:
            if time.monotonic() - self._status_checked_at < 15:
                return self._status_details

            self._status_checked_at = time.monotonic()
            self._status_details = await self._check_supabase_tables()
            return self._status_details

    async def _check_supabase_tables(self) -> Dict[str, Any]:
        if not self.supabase_url or not self.api_key:
            self.supabase_ready = False
            return {
                "connected": False,
                "message": "Supabase credentials missing in .env",
                "tables_exist": False,
                "ready": False,
            }
        if not SUPABASE_SECRET_KEY:
            self.supabase_ready = False
            return {
                "connected": False,
                "message": "The secured Supabase schema requires SUPABASE_SECRET_KEY on the backend; the publishable key alone cannot manage private data.",
                "tables_exist": False,
                "ready": False,
            }

        try:
            async with self._http_client(timeout=5.0) as client:
                checks = await asyncio.gather(*(
                    client.get(
                        f"{self.supabase_url}/rest/v1/{table}?select=id&limit=0",
                        headers=self.headers,
                    )
                    for table in ("chats", "messages", "memories")
                ))
                missing = [
                    table for table, response in zip(("chats", "messages", "memories"), checks)
                    if response.status_code != 200
                ]
                if missing:
                    self.supabase_ready = False
                    return {
                        "connected": True,
                        "message": f"Supabase is reachable, but required table access failed: {', '.join(missing)}. Run the updated Supabase.sql and confirm the backend service-role key.",
                        "tables_exist": False,
                        "ready": False,
                    }
                migration_error = await self._migrate_local_data(client)
                if migration_error:
                    self.supabase_ready = False
                    return {
                        "connected": True,
                        "message": migration_error,
                        "tables_exist": True,
                        "ready": False,
                    }
                self.supabase_ready = True
                return {
                    "connected": True,
                    "message": "Supabase tables are ready; local-only records have been synchronized.",
                    "tables_exist": True,
                    "ready": True,
                }
        except httpx.HTTPError as e:
            self.supabase_ready = False
            logging.warning("Could not reach Supabase: %s", e)
            return {
                "connected": False,
                "message": f"Could not reach Supabase endpoint: {e}",
                "tables_exist": False,
                "ready": False,
            }

    async def _migrate_local_data(self, client: httpx.AsyncClient) -> Optional[str]:
        if self._local_migration_done:
            return None

        def load_local_records() -> Dict[str, List[Dict[str, Any]]]:
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.row_factory = sqlite3.Row
            result = {
                table: [dict(row) for row in conn.execute(f"SELECT * FROM {table}")]
                for table in ("chats", "messages", "memories")
            }
            conn.close()
            return result

        records = await asyncio.to_thread(load_local_records)
        local_chat_ids = {row["id"] for row in records["chats"]}
        for table in ("chats", "messages", "memories"):
            normalized = []
            for row in records[table]:
                row.pop("rowid", None)
                for key in ("metadata", "sources"):
                    if key in row and isinstance(row[key], str):
                        try:
                            row[key] = json.loads(row[key])
                        except json.JSONDecodeError:
                            row[key] = {} if key == "metadata" else []
                if table == "chats":
                    row.pop("is_archived", None)
                for key in ("is_pinned",):
                    if key in row:
                        row[key] = bool(row[key])
                if table == "memories" and row.get("chat_id") not in local_chat_ids:
                    row["chat_id"] = None
                normalized.append(row)

            for start in range(0, len(normalized), 100):
                response = await client.post(
                    f"{self.supabase_url}/rest/v1/{table}?on_conflict=id",
                    headers={
                        **self.headers,
                        "Prefer": "resolution=ignore-duplicates,return=minimal",
                    },
                    json=normalized[start:start + 100],
                )
                if response.status_code not in (200, 201, 204):
                    logging.error(
                        "Local-to-Supabase migration failed for %s: %s %s",
                        table,
                        response.status_code,
                        response.text,
                    )
                    return (
                        f"Supabase schema is present, but local {table} could not be "
                        "synchronized. Check that the backend uses the Supabase service-role key."
                    )

        self._local_migration_done = True
        return None

    async def _run_local(self, operation: Callable[[], Result]) -> Result:
        return await asyncio.to_thread(operation)

    async def delete_local_user_data(self, user_email: str) -> None:
        def delete_user_records() -> None:
            conn = sqlite3.connect(LOCAL_DB_PATH)
            try:
                conn.execute("BEGIN")
                conn.execute(
                    """DELETE FROM messages
                       WHERE chat_id IN (
                           SELECT id FROM chats WHERE user_email = ?
                       )""",
                    (user_email,),
                )
                conn.execute("DELETE FROM chats WHERE user_email = ?", (user_email,))
                conn.execute("DELETE FROM memories WHERE user_email = ?", (user_email,))
                conn.commit()
            except sqlite3.Error:
                conn.rollback()
                raise
            finally:
                conn.close()

        await self._run_local(delete_user_records)

    def _mark_cloud_operation_failed(self) -> None:
        self.supabase_ready = False
        self._status_checked_at = 0.0
        self._local_migration_done = False

    # ==================== CHAT METHODS ====================

    async def get_chats(self, user_email: str = DEFAULT_USER_EMAIL) -> List[Dict[str, Any]]:
        """Retrieve all chats for a user, sorted by updated_at descending."""
        await self.verify_supabase_tables()

        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.get(
                        f"{self.supabase_url}/rest/v1/chats?user_email=eq.{user_email}&order=is_pinned.desc,updated_at.desc",
                        headers=self.headers,
                    )
                    if res.status_code == 200:
                        return res.json()
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase get_chats returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase get_chats failed; using local data: %s", e)

        # Local fallback
        def load_chats():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT * FROM chats WHERE user_email = ? ORDER BY is_pinned DESC, updated_at DESC",
                (user_email,),
            ).fetchall()
            conn.close()
            result = []
            for row in rows:
                item = dict(row)
                item["is_pinned"] = bool(item["is_pinned"])
                item.pop("is_archived", None)
                try:
                    item["metadata"] = json.loads(item["metadata"] or "{}")
                except json.JSONDecodeError:
                    item["metadata"] = {}
                result.append(item)
            return result

        return await self._run_local(load_chats)

    async def create_chat(
        self,
        title: str = "New Conversation",
        model: str = DEFAULT_MODEL,
        user_email: str = DEFAULT_USER_EMAIL,
        system_prompt: str = "",
    ) -> Dict[str, Any]:
        """Create a new chat session."""
        chat_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "id": chat_id,
            "user_email": user_email,
            "title": title,
            "model": model,
            "is_pinned": False,
            "system_prompt": system_prompt,
            "metadata": {},
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.post(
                        f"{self.supabase_url}/rest/v1/chats",
                        headers=self.headers,
                        json=payload,
                    )
                    if res.status_code in (200, 201):
                        items = res.json()
                        return items[0] if isinstance(items, list) and items else payload
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase create_chat returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase create_chat failed; using local storage: %s", e)

        # Local fallback
        def save_chat():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.execute(
                """INSERT INTO chats (id, user_email, title, model, is_pinned, system_prompt, metadata, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    chat_id, user_email, title, model, 0, system_prompt,
                    json.dumps({}), now_iso, now_iso,
                ),
            )
            conn.commit()
            conn.close()

        await self._run_local(save_chat)
        return payload

    async def get_chat(
        self, chat_id: str, user_email: str = DEFAULT_USER_EMAIL
    ) -> Optional[Dict[str, Any]]:
        """Get a specific chat by ID."""
        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.get(
                        f"{self.supabase_url}/rest/v1/chats?id=eq.{chat_id}&user_email=eq.{user_email}&limit=1",
                        headers=self.headers,
                    )
                    if res.status_code == 200:
                        items = res.json()
                        if items:
                            return items[0]
                        return None
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase get_chat returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase get_chat failed; using local data: %s", e)

        # Local fallback
        def load_chat():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.row_factory = sqlite3.Row
            row = conn.execute(
                "SELECT * FROM chats WHERE id = ? AND user_email = ?",
                (chat_id, user_email),
            ).fetchone()
            conn.close()
            return row

        row = await self._run_local(load_chat)
        if not row:
            return None
        d = dict(row)
        d["is_pinned"] = bool(d["is_pinned"])
        d.pop("is_archived", None)
        try:
            d["metadata"] = json.loads(d["metadata"] or "{}")
        except json.JSONDecodeError:
            d["metadata"] = {}
        return d

    async def update_chat(
        self,
        chat_id: str,
        updates: Dict[str, Any],
        user_email: str = DEFAULT_USER_EMAIL,
    ) -> Optional[Dict[str, Any]]:
        """Update chat details (title, pinned status, model, etc.)."""
        allowed = {"title", "is_pinned", "model", "system_prompt", "metadata"}
        updates = {key: value for key, value in updates.items() if key in allowed}
        if not updates:
            return await self.get_chat(chat_id, user_email)
        updates["updated_at"] = datetime.now(timezone.utc).isoformat()
        await self.verify_supabase_tables()

        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.patch(
                        f"{self.supabase_url}/rest/v1/chats?id=eq.{chat_id}&user_email=eq.{user_email}",
                        headers=self.headers,
                        json=updates,
                    )
                    if res.status_code in (200, 204):
                        items = res.json() if res.content else []
                        if items:
                            return items[0]
                        if res.status_code == 204:
                            return await self.get_chat(chat_id, user_email)
                        return None
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase update_chat returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase update_chat failed; using local storage: %s", e)

        # Local fallback
        def save_updates():
            fields = []
            values = []
            for key, value in updates.items():
                fields.append(f"{key} = ?")
                if isinstance(value, (dict, list)):
                    values.append(json.dumps(value))
                elif isinstance(value, bool):
                    values.append(int(value))
                else:
                    values.append(value)
            values.extend((chat_id, user_email))
            conn = sqlite3.connect(LOCAL_DB_PATH)
            cursor = conn.execute(
                f"UPDATE chats SET {', '.join(fields)} WHERE id = ? AND user_email = ?",
                tuple(values),
            )
            conn.commit()
            changed = cursor.rowcount
            conn.close()
            return changed

        if not await self._run_local(save_updates):
            return None
        return await self.get_chat(chat_id, user_email)

    async def delete_chat(
        self, chat_id: str, user_email: str = DEFAULT_USER_EMAIL
    ) -> bool:
        """Delete a chat and its messages."""
        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.delete(
                        f"{self.supabase_url}/rest/v1/chats?id=eq.{chat_id}&user_email=eq.{user_email}",
                        headers=self.headers,
                    )
                    if res.status_code == 200:
                        return bool(res.json()) if res.content else True
                    if res.status_code == 204:
                        return True
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase delete_chat returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase delete_chat failed; using local storage: %s", e)

        def remove_chat():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.execute(
                "DELETE FROM messages WHERE chat_id IN (SELECT id FROM chats WHERE id = ? AND user_email = ?)",
                (chat_id, user_email),
            )
            cursor = conn.execute(
                "DELETE FROM chats WHERE id = ? AND user_email = ?", (chat_id, user_email)
            )
            conn.commit()
            changed = cursor.rowcount
            conn.close()
            return changed > 0

        return await self._run_local(remove_chat)

    # ==================== MESSAGE METHODS ====================

    async def get_messages(
        self,
        chat_id: str,
        limit: Optional[int] = None,
        before: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Retrieve messages in chronological order, optionally paging backwards."""
        await self.verify_supabase_tables()
        bounded_limit = max(1, min(limit, 101)) if limit is not None else None
        if self.supabase_ready:
            try:
                query = f"{self.supabase_url}/rest/v1/messages?chat_id=eq.{chat_id}"
                if before:
                    query += f"&created_at=lt.{quote(before, safe='')}"
                query += "&order=created_at.desc,id.desc"
                if bounded_limit is not None:
                    query += f"&limit={bounded_limit}"
                async with self._http_client(timeout=8.0) as client:
                    res = await client.get(
                        query,
                        headers=self.headers,
                    )
                    if res.status_code == 200:
                        return list(reversed(res.json()))
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase get_messages returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase get_messages failed; using local data: %s", e)

        def load_messages():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.row_factory = sqlite3.Row
            conditions = ["chat_id = ?"]
            values: List[Any] = [chat_id]
            if before:
                conditions.append("created_at < ?")
                values.append(before)
            sql = (
                "SELECT * FROM messages WHERE "
                + " AND ".join(conditions)
                + " ORDER BY created_at DESC, id DESC"
            )
            if bounded_limit is not None:
                sql += " LIMIT ?"
                values.append(bounded_limit)
            rows = conn.execute(sql, values).fetchall()
            conn.close()
            result = []
            for row in rows:
                item = dict(row)
                try:
                    item["sources"] = json.loads(item["sources"] or "[]")
                except json.JSONDecodeError:
                    item["sources"] = []
                try:
                    item["metadata"] = json.loads(item["metadata"] or "{}")
                except json.JSONDecodeError:
                    item["metadata"] = {}
                result.append(item)
            return list(reversed(result))

        return await self._run_local(load_messages)

    async def add_message(
        self,
        chat_id: str,
        role: str,
        content: str,
        sources: Optional[List[Dict[str, Any]]] = None,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        """Save a new message and refresh the chat's updated_at."""
        msg_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        sources_list = sources or []
        metadata_dict = metadata or {}

        payload = {
            "id": msg_id,
            "chat_id": chat_id,
            "role": role,
            "content": content,
            "sources": sources_list,
            "metadata": metadata_dict,
            "created_at": now_iso,
        }

        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.post(
                        f"{self.supabase_url}/rest/v1/messages",
                        headers=self.headers,
                        json=payload,
                    )
                    # Also touch chat updated_at
                    await client.patch(
                        f"{self.supabase_url}/rest/v1/chats?id=eq.{chat_id}",
                        headers=self.headers,
                        json={"updated_at": now_iso},
                    )
                    if res.status_code in (200, 201):
                        items = res.json()
                        return items[0] if isinstance(items, list) and items else payload
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase add_message returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase add_message failed; using local storage: %s", e)

        # Local fallback
        def save_message():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.execute(
                """INSERT INTO messages (id, chat_id, role, content, sources, metadata, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (
                    msg_id, chat_id, role, content, json.dumps(sources_list),
                    json.dumps(metadata_dict), now_iso,
                ),
            )
            conn.execute(
                "UPDATE chats SET updated_at = ? WHERE id = ?", (now_iso, chat_id)
            )
            conn.commit()
            conn.close()

        await self._run_local(save_message)
        return payload

    async def delete_message(
        self, message_id: str, chat_id: str, user_email: str = DEFAULT_USER_EMAIL
    ) -> bool:
        """Delete one message only when its chat belongs to the requested user."""
        if not await self.get_chat(chat_id, user_email):
            return False
        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    response = await client.delete(
                        f"{self.supabase_url}/rest/v1/messages?id=eq.{message_id}&chat_id=eq.{chat_id}",
                        headers=self.headers,
                    )
                    if response.status_code == 200:
                        return bool(response.json()) if response.content else True
                    if response.status_code == 204:
                        return True
                    self._mark_cloud_operation_failed()
            except httpx.HTTPError as error:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase delete_message failed: %s", error)

        def remove_message():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            cursor = conn.execute(
                """DELETE FROM messages
                   WHERE id = ? AND chat_id IN (
                       SELECT id FROM chats WHERE id = ? AND user_email = ?
                   )""",
                (message_id, chat_id, user_email),
            )
            conn.commit()
            changed = cursor.rowcount
            conn.close()
            return changed > 0

        return await self._run_local(remove_message)

    # ==================== CROSS-CHAT MEMORY METHODS ====================

    async def get_all_memories(
        self, user_email: str = DEFAULT_USER_EMAIL
    ) -> List[Dict[str, Any]]:
        """Fetch all persistent memories for the user."""
        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.get(
                        f"{self.supabase_url}/rest/v1/memories?user_email=eq.{user_email}&order=created_at.desc&limit=500",
                        headers=self.headers,
                    )
                    if res.status_code == 200:
                        return res.json()
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase get_all_memories returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase get_all_memories failed; using local data: %s", e)

        def load_memories():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                "SELECT * FROM memories WHERE user_email = ? ORDER BY created_at DESC LIMIT 500",
                (user_email,),
            ).fetchall()
            conn.close()
            return [dict(row) for row in rows]

        return await self._run_local(load_memories)

    async def add_memory(
        self,
        memory_text: str,
        category: str = "user_fact",
        chat_id: Optional[str] = None,
        user_email: str = DEFAULT_USER_EMAIL,
        importance_weight: float = 1.0,
    ) -> Dict[str, Any]:
        """Save a new persistent memory item for cross-chat learning."""
        mem_id = str(uuid.uuid4())
        now_iso = datetime.now(timezone.utc).isoformat()
        payload = {
            "id": mem_id,
            "user_email": user_email,
            "chat_id": chat_id,
            "category": category,
            "memory_text": memory_text,
            "importance_weight": importance_weight,
            "created_at": now_iso,
            "updated_at": now_iso,
        }

        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.post(
                        f"{self.supabase_url}/rest/v1/memories",
                        headers=self.headers,
                        json=payload,
                    )
                    if res.status_code in (200, 201):
                        items = res.json()
                        return items[0] if isinstance(items, list) and items else payload
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase add_memory returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase add_memory failed; using local storage: %s", e)

        # Local fallback
        def save_memory():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.execute(
                """INSERT INTO memories (id, user_email, chat_id, category, memory_text, importance_weight, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    mem_id, user_email, chat_id, category, memory_text,
                    importance_weight, now_iso, now_iso,
                ),
            )
            conn.commit()
            conn.close()

        await self._run_local(save_memory)
        return payload

    async def delete_memory(
        self, memory_id: str, user_email: str = DEFAULT_USER_EMAIL
    ) -> bool:
        """Delete a persistent memory."""
        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    res = await client.delete(
                        f"{self.supabase_url}/rest/v1/memories?id=eq.{memory_id}&user_email=eq.{user_email}",
                        headers=self.headers,
                    )
                    if res.status_code == 200:
                        return bool(res.json()) if res.content else True
                    if res.status_code == 204:
                        return True
                    self._mark_cloud_operation_failed()
                    logging.warning("Supabase delete_memory returned %s: %s", res.status_code, res.text)
            except httpx.HTTPError as e:
                self._mark_cloud_operation_failed()
                logging.warning("Supabase delete_memory failed; using local storage: %s", e)

        def remove_memory():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            cursor = conn.execute(
                "DELETE FROM memories WHERE id = ? AND user_email = ?",
                (memory_id, user_email),
            )
            conn.commit()
            changed = cursor.rowcount
            conn.close()
            return changed > 0

        return await self._run_local(remove_memory)

    async def search_cross_chat_history(
        self,
        query: str,
        user_email: str = DEFAULT_USER_EMAIL,
        limit: int = 10,
        exclude_chat_id: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Search messages across all past chats to empower continuous learning."""
        limit = max(1, min(limit, 50))
        query = query.strip()[:500]
        if not query:
            return []
        await self.verify_supabase_tables()
        if self.supabase_ready:
            try:
                async with self._http_client(timeout=8.0) as client:
                    # Try using RPC if present, otherwise direct filter
                    rpc_res = await client.post(
                        f"{self.supabase_url}/rest/v1/rpc/search_user_messages",
                        headers=self.headers,
                        json={"query_text": query, "p_user_email": user_email, "match_limit": limit},
                    )
                    if rpc_res.status_code == 200:
                        results = rpc_res.json()
                        if exclude_chat_id:
                            results = [
                                row for row in results
                                if row.get("chat_id") != exclude_chat_id
                            ]
                        return results[:limit]
            except httpx.HTTPError as e:
                logging.warning("Supabase history search failed; using local search: %s", e)

        # Local fallback search
        words = query.split()[:12]
        like_clauses = " OR ".join(["m.content LIKE ? ESCAPE '\\'"] * len(words))
        exclude_clause = " AND c.id != ?" if exclude_chat_id else ""
        params = []
        for word in words:
            escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            params.append(f"%{escaped}%")

        def find_local_history():
            conn = sqlite3.connect(LOCAL_DB_PATH)
            conn.row_factory = sqlite3.Row
            rows = conn.execute(
                f"""SELECT m.*, c.title as chat_title
                    FROM messages m
                    JOIN chats c ON m.chat_id = c.id
                    WHERE c.user_email = ? AND ({like_clauses}){exclude_clause}
                    ORDER BY m.created_at DESC LIMIT ?""",
                [
                    user_email,
                    *params,
                    *([exclude_chat_id] if exclude_chat_id else []),
                    limit,
                ],
            ).fetchall()
            conn.close()
            result = []
            for row in rows:
                item = dict(row)
                try:
                    item["sources"] = json.loads(item["sources"] or "[]")
                except json.JSONDecodeError:
                    item["sources"] = []
                try:
                    item["metadata"] = json.loads(item["metadata"] or "{}")
                except json.JSONDecodeError:
                    item["metadata"] = {}
                result.append(item)
            return result

        return await self._run_local(find_local_history)


db = DatabaseService()
