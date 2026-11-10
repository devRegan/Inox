import sqlite3
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from database import DatabaseService
from memory import auto_extract_and_learn


class DatabaseServiceTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "test.sqlite"
        self.path_patch = patch("database.LOCAL_DB_PATH", self.db_path)
        self.path_patch.start()
        self.db = DatabaseService()
        self.db.supabase_ready = False
        self.verify_patch = patch.object(
            self.db,
            "verify_supabase_tables",
            new=AsyncMock(return_value={"connected": False, "tables_exist": False}),
        )
        self.verify_patch.start()

    async def asyncTearDown(self):
        self.verify_patch.stop()
        self.path_patch.stop()
        self.temp_dir.cleanup()

    async def test_chat_ownership_and_update(self):
        chat = await self.db.create_chat(title="private")

        self.assertIsNone(await self.db.get_chat(chat["id"], "someone-else@example.com"))
        self.assertIsNone(
            await self.db.update_chat(
                chat["id"], {"title": "taken"}, user_email="someone-else@example.com"
            )
        )
        updated = await self.db.update_chat(chat["id"], {"title": "updated"})

        self.assertEqual(updated["title"], "updated")

    async def test_new_chat_is_saved_and_listed_immediately(self):
        chat = await self.db.create_chat(title="New Conversation")

        self.assertEqual((await self.db.get_chats())[0]["id"], chat["id"])
        self.assertNotIn("is_archived", chat)

    async def test_local_lookup_indexes_are_created(self):
        connection = sqlite3.connect(self.db_path)
        try:
            indexes = {
                row[0]
                for row in connection.execute(
                    "SELECT name FROM sqlite_master WHERE type = 'index'"
                )
            }
        finally:
            connection.close()

        self.assertTrue({
            "idx_local_chats_user_pinned_updated",
            "idx_local_messages_chat_created",
            "idx_local_memories_user_created",
        }.issubset(indexes))

    async def test_shared_http_client_avoids_creating_a_request_client(self):
        shared_client = object()
        self.db.set_http_client(shared_client)
        try:
            with patch("database.httpx.AsyncClient", side_effect=AssertionError):
                async with self.db._http_client(timeout=8.0) as client:
                    self.assertIs(client, shared_client)
        finally:
            self.db.set_http_client(None)

    async def test_message_paging_is_chronological(self):
        chat = await self.db.create_chat()
        for content in ("one", "two", "three"):
            await self.db.add_message(chat["id"], "user", content)

        page = await self.db.get_messages(chat["id"], limit=2)

        self.assertEqual([message["content"] for message in page], ["two", "three"])

    async def test_before_cursor_returns_only_older_messages(self):
        chat = await self.db.create_chat()
        messages = [
            await self.db.add_message(chat["id"], "user", content)
            for content in ("one", "two", "three")
        ]

        page = await self.db.get_messages(
            chat["id"], limit=1, before=messages[2]["created_at"]
        )

        self.assertEqual([message["content"] for message in page], ["two"])

    async def test_deletes_report_missing_rows(self):
        chat = await self.db.create_chat()

        self.assertFalse(await self.db.delete_chat("missing"))
        self.assertTrue(await self.db.delete_chat(chat["id"]))
        self.assertFalse(await self.db.delete_chat(chat["id"]))

    async def test_account_cleanup_removes_only_the_users_local_data(self):
        alice_chat = await self.db.create_chat(user_email="alice@example.com")
        bob_chat = await self.db.create_chat(user_email="bob@example.com")
        await self.db.add_message(alice_chat["id"], "user", "Alice's private message")
        await self.db.add_message(bob_chat["id"], "user", "Keep Bob's message")
        await self.db.add_memory("Alice's private memory", user_email="alice@example.com")
        await self.db.add_memory("Keep Bob's memory", user_email="bob@example.com")

        await self.db.delete_local_user_data("alice@example.com")

        self.assertEqual(await self.db.get_chats("alice@example.com"), [])
        self.assertEqual(
            [chat["id"] for chat in await self.db.get_chats("bob@example.com")],
            [bob_chat["id"]],
        )
        self.assertEqual(await self.db.get_all_memories("alice@example.com"), [])
        self.assertEqual(
            [memory["memory_text"] for memory in await self.db.get_all_memories("bob@example.com")],
            ["Keep Bob's memory"],
        )
        self.assertEqual(
            [
                message["content"]
                for message in await self.db.get_messages(bob_chat["id"])
            ],
            ["Keep Bob's message"],
        )

    async def test_search_escapes_like_wildcards_and_excludes_chat(self):
        first = await self.db.create_chat(title="first")
        second = await self.db.create_chat(title="second")
        await self.db.add_message(first["id"], "user", "price is 100% today")
        await self.db.add_message(second["id"], "user", "price is 100 units")

        results = await self.db.search_cross_chat_history("100%", exclude_chat_id=first["id"])

        self.assertEqual(len(results), 0)
        matching = await self.db.search_cross_chat_history("100%")
        self.assertEqual(len(matching), 1)
        self.assertEqual(matching[0]["chat_id"], first["id"])

    async def test_local_records_migrate_in_foreign_key_order(self):
        chat = await self.db.create_chat()
        await self.db.add_message(chat["id"], "user", "preserve this")
        await self.db.add_memory("remember this", chat_id=chat["id"])
        await self.db.add_memory("orphaned memory", chat_id="deleted-chat-id")
        requests = []

        class FakeSupabaseClient:
            async def post(self, url, headers, json):
                requests.append((url, json))
                return SimpleNamespace(status_code=201, text="")

        error = await self.db._migrate_local_data(FakeSupabaseClient())

        self.assertIsNone(error)
        self.assertEqual(
            [request[0].split("/rest/v1/")[1].split("?")[0] for request in requests],
            ["chats", "messages", "memories"],
        )
        self.assertEqual(requests[1][1][0]["content"], "preserve this")
        self.assertIsNone(requests[2][1][1]["chat_id"])

    async def test_empty_local_tables_are_not_uploaded(self):
        requests = []

        class FakeSupabaseClient:
            async def post(self, url, headers, json):
                requests.append(url)
                return SimpleNamespace(status_code=201, text="")

        error = await self.db._migrate_local_data(FakeSupabaseClient())

        self.assertIsNone(error)
        self.assertEqual(requests, [])

    async def test_supabase_delete_handles_204_status(self):
        self.db.supabase_ready = True
        fake_response = SimpleNamespace(status_code=204, content=b"", text="")
        with patch("httpx.AsyncClient.delete", new=AsyncMock(return_value=fake_response)):
            self.assertTrue(await self.db.delete_chat("test-chat-id"))

    async def test_supabase_get_messages_encodes_before_cursor(self):
        self.db.supabase_ready = True
        fake_response = SimpleNamespace(
            status_code=200,
            json=lambda: [{"id": "m1", "content": "msg", "sources": [], "metadata": {}}],
        )
        called_urls = []
        async def fake_get(url, headers):
            called_urls.append(url)
            return fake_response

        with patch("httpx.AsyncClient.get", side_effect=fake_get):
            await self.db.get_messages(
                "chat-123", before="2026-10-30T13:40:00+00:00"
            )
            self.assertTrue(any("%2B00%3A00" in u for u in called_urls))
            self.assertTrue(any("order=created_at.desc%2Cid.desc" in u or "order=created_at.desc,id.desc" in u for u in called_urls))


class MemoryExtractionTests(unittest.IsolatedAsyncioTestCase):
    async def test_extracts_only_the_fact_and_deduplicates(self):
        memory_db = AsyncMock()
        memory_db.get_all_memories.return_value = []
        with patch("memory.db", memory_db):
            await auto_extract_and_learn(
                "I prefer TypeScript. I like coffee.",
                "Acknowledged.",
                "chat-id",
            )

        self.assertEqual(memory_db.add_memory.await_count, 2)
        facts = [call.kwargs["memory_text"] for call in memory_db.add_memory.await_args_list]
        self.assertEqual(facts, ["TypeScript", "coffee"])


if __name__ == "__main__":
    unittest.main()
