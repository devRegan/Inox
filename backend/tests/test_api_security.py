import base64
import unittest
from pydantic import ValidationError
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

from main import (
    ACCOUNT_DELETE_CONFIRMATION,
    ChatStreamRequest,
    SESSION_TOKEN,
    UpdateChatRequest,
    VerifiedSupabaseUser,
    _is_pdf_generation_request,
    _is_pdf_only_request,
    app,
    db,
    verify_supabase_access_token,
)


class LocalApiSecurityTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.verify_supabase_user = patch(
            "main.verify_supabase_access_token",
            new=AsyncMock(
                return_value=VerifiedSupabaseUser(
                    id="alice-user-id",
                    email="alice@example.com",
                    name="Alice",
                )
            ),
        )
        self.verify_supabase_user.start()
        self.addCleanup(self.verify_supabase_user.stop)
        self.auth_headers = {
            "Authorization": f"Bearer {SESSION_TOKEN}",
            "X-Supabase-Access-Token": "valid-test-token",
        }

    def test_api_routes_require_local_session_token(self):
        self.assertEqual(self.client.get("/api/models").status_code, 401)
        response = self.client.get(
            "/api/models",
            headers={"Authorization": f"Bearer {SESSION_TOKEN}"},
        )
        self.assertEqual(response.status_code, 401)
        response = self.client.get("/api/models", headers=self.auth_headers)
        self.assertEqual(response.status_code, 200)

    def test_lifespan_initializes_and_closes_shared_http_clients(self):
        with TestClient(app):
            self.assertIsNotNone(db._shared_http_client)

        self.assertIsNone(db._shared_http_client)

    def test_api_rejects_invalid_supabase_sessions(self):
        with patch(
            "main.verify_supabase_access_token",
            new=AsyncMock(
                side_effect=HTTPException(
                    status_code=401, detail="Supabase session is invalid or expired."
                )
            ),
        ):
            response = self.client.get("/api/models", headers=self.auth_headers)
        self.assertEqual(response.status_code, 401)

    def test_chat_queries_are_scoped_to_verified_account_email(self):
        with patch("main.db.get_chats", new=AsyncMock(return_value=[])) as get_chats:
            response = self.client.get("/api/chats", headers=self.auth_headers)

        self.assertEqual(response.status_code, 200)
        get_chats.assert_awaited_once_with(user_email="alice@example.com")

    def test_first_message_creates_chat_and_generates_title_after_response(self):
        chat = {
            "id": "new-chat-id",
            "title": "New Conversation",
            "model": "openai/gpt-oss-120b",
            "is_pinned": False,
            "created_at": "2026-01-01T00:00:00+00:00",
            "updated_at": "2026-01-01T00:00:00+00:00",
        }
        saved_user_message = {
            "id": "user-message-id",
            "role": "user",
            "content": "Explain the solar system",
        }
        saved_assistant_message = {
            "id": "assistant-message-id",
            "role": "assistant",
            "content": "The solar system contains the Sun and orbiting bodies.",
        }
        updated_chat = {**chat, "title": "Our Solar System"}
        called_models = []

        async def fake_stream(messages, model, **kwargs):
            called_models.append(model)
            if model == "openai/gpt-oss-20b":
                yield "Our Solar System"
            else:
                yield saved_assistant_message["content"]

        with (
            patch("main.db.create_chat", new=AsyncMock(return_value=chat)) as create_chat,
            patch("main.db.get_chat", new=AsyncMock(return_value=chat)),
            patch(
                "main.db.add_message",
                new=AsyncMock(
                    side_effect=[saved_user_message, saved_assistant_message]
                ),
            ),
            patch(
                "main.db.get_messages",
                new=AsyncMock(return_value=[saved_user_message]),
            ),
            patch(
                "main.db.update_chat",
                new=AsyncMock(return_value=updated_chat),
            ) as update_chat,
            patch("main.should_trigger_search", return_value=False),
            patch("main.stream_groq_completion", side_effect=fake_stream),
        ):
            removed_create_response = self.client.post(
                "/api/chats",
                headers=self.auth_headers,
                json={"title": "New Conversation"},
            )
            response = self.client.post(
                "/api/chat/stream",
                headers=self.auth_headers,
                json={
                    "message": "Explain the solar system",
                    "enable_memory": False,
                    "enable_web_search": False,
                },
            )

        self.assertEqual(removed_create_response.status_code, 405)
        self.assertEqual(response.status_code, 200)
        create_chat.assert_awaited_once_with(
            title="New Conversation",
            model="openai/gpt-oss-120b",
            user_email="alice@example.com",
        )
        self.assertEqual(
            called_models,
            ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
        )
        update_chat.assert_awaited_once_with(
            "new-chat-id",
            {"title": "Our Solar System"},
            user_email="alice@example.com",
        )
        self.assertIn('"title": "Our Solar System"', response.text)

    def test_document_generation_uses_selected_ai_model_and_returns_draft(self):
        captured = {}

        async def fake_stream(messages, model, temperature, max_tokens):
            captured["messages"] = messages
            captured["model"] = model
            captured["temperature"] = temperature
            captured["max_tokens"] = max_tokens
            yield "# Project Proposal\n\nDraft content."

        with patch("main.stream_groq_completion", side_effect=fake_stream):
            response = self.client.post(
                "/api/documents/generate",
                headers=self.auth_headers,
                json={
                    "prompt": "Write a project proposal",
                    "model": "qwen/qwen3.8-27b",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"content": "# Project Proposal\n\nDraft content."},
        )
        self.assertEqual(captured["model"], "qwen/qwen3.8-27b")
        self.assertEqual(captured["temperature"], 0.5)
        self.assertEqual(captured["max_tokens"], 6000)
        self.assertIn("Write a project proposal", captured["messages"][1]["content"])

    def test_pdf_request_uses_chat_context_and_marks_response_for_download(self):
        chat = {
            "id": "pdf-chat",
            "title": "Cars and society",
            "model": "openai/gpt-oss-120b",
        }
        saved_user_message = {
            "id": "user-message",
            "role": "user",
            "content": "Make a PDF about cars based on this chat",
        }
        saved_assistant_message = {
            "id": "assistant-message",
            "role": "assistant",
            "content": "# The Automobile\n\nA complete essay.",
        }
        history = [
            {
                "id": f"history-{index}",
                "role": "user" if index % 2 == 0 else "assistant",
                "content": f"Conversation insight {index}",
            }
            for index in range(22)
        ] + [saved_user_message]
        captured = {}

        async def fake_stream(messages, model):
            captured["messages"] = messages
            yield "# The Automobile\n\nA complete essay."

        with (
            patch("main.db.get_chat", new=AsyncMock(return_value=chat)),
            patch(
                "main.db.add_message",
                new=AsyncMock(side_effect=[saved_user_message, saved_assistant_message]),
            ) as add_message,
            patch("main.db.get_messages", new=AsyncMock(return_value=history)),
            patch("main.should_trigger_search", return_value=False),
            patch("main.stream_groq_completion", side_effect=fake_stream),
            patch("main.auto_extract_and_learn", new=AsyncMock(return_value=None)) as learn,
        ):
            response = self.client.post(
                "/api/chat/stream",
                headers=self.auth_headers,
                json={
                    "message": "Make a PDF about cars based on this chat",
                    "chat_id": "pdf-chat",
                    "enable_memory": False,
                    "enable_web_search": False,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertLess(
            response.text.index('"type": "document_mode"'),
            response.text.index('"type": "token"'),
        )
        self.assertIn('"document_pdf": true', response.text)
        self.assertIn('"document_pdf_only": true', response.text)
        self.assertIn('"document_title": "The Automobile"', response.text)
        self.assertEqual(
            [message["content"] for message in captured["messages"][1:]],
            [message["content"] for message in history],
        )
        self.assertIn("focus only on the topic or scope", captured["messages"][0]["content"])
        self.assertEqual(
            add_message.await_args_list[1].kwargs["metadata"]["document_pdf"],
            True,
        )
        learn.assert_not_awaited()

    def test_pdf_request_detection_avoids_unrelated_pdf_questions(self):
        self.assertTrue(_is_pdf_generation_request("Make me a PDF about cars"))
        self.assertTrue(_is_pdf_generation_request("Create a PDF from this conversation"))
        self.assertFalse(_is_pdf_generation_request("What is a PDF file?"))
        self.assertTrue(_is_pdf_only_request("Make a PDF about cars"))
        self.assertFalse(_is_pdf_only_request("Make a PDF about cars and explain it here too"))

    def test_document_pdf_download_formats_generated_content(self):
        response = self.client.post(
            "/api/documents/pdf",
            headers=self.auth_headers,
            json={
                "title": "Project Proposal",
                "content": "# Overview\n\nA **formatted** document.",
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/pdf")
        self.assertTrue(response.content.startswith(b"%PDF-"))
        self.assertIn(
            'filename="Project-Proposal.pdf"',
            response.headers["content-disposition"],
        )

    def test_account_deletion_requires_exact_confirmation(self):
        response = self.client.request(
            "DELETE",
            "/api/account",
            headers=self.auth_headers,
            json={"confirmation": "yes delete account"},
        )

        self.assertEqual(response.status_code, 422)

    def test_account_deletion_uses_verified_user_id_and_cleans_local_data(self):
        with (
            patch("main.SUPABASE_URL", "https://supabase.example"),
            patch("main.SUPABASE_SECRET_KEY", "service-role-test-key"),
            patch(
                "main.httpx.AsyncClient.request",
                new=AsyncMock(
                    return_value=SimpleNamespace(status_code=204)
                ),
            ) as delete_request,
            patch(
                "main.httpx.AsyncClient.delete",
                new=AsyncMock(return_value=SimpleNamespace(status_code=200)),
            ) as delete_user_request,
            patch(
                "main.db.delete_local_user_data",
                new=AsyncMock(),
            ) as delete_local_user_data,
        ):
            response = self.client.request(
                "DELETE",
                "/api/account",
                headers=self.auth_headers,
                json={"confirmation": ACCOUNT_DELETE_CONFIRMATION},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"success": True})
        storage_delete = delete_request.await_args
        self.assertEqual(storage_delete.args[0], "DELETE")
        self.assertIn(
            "/storage/v1/object/profile-photos",
            storage_delete.args[1],
        )
        self.assertEqual(
            storage_delete.kwargs["json"],
            {"prefixes": ["alice-user-id/avatar"]},
        )
        self.assertIn(
            "/auth/v1/admin/users/alice-user-id",
            delete_user_request.await_args.args[0],
        )
        delete_local_user_data.assert_awaited_once_with("alice@example.com")

    def test_session_token_requires_frontend_origin(self):
        self.assertEqual(self.client.get("/api/session").status_code, 403)
        response = self.client.get(
            "/api/session",
            headers={"Origin": "http://localhost:3000"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["token"], SESSION_TOKEN)

    def test_session_token_allows_configured_frontend_origin(self):
        frontend_origin = "https://ionx-frontend.onrender.com"
        allowed_origins = {"http://localhost:3000", frontend_origin}
        with patch("main.ALLOWED_FRONTEND_ORIGINS", allowed_origins):
            response = self.client.get(
                "/api/session",
                headers={"Origin": frontend_origin},
            )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["token"], SESSION_TOKEN)

    def test_cors_preflight_allows_only_local_frontend(self):
        allowed = self.client.options(
            "/api/models",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": (
                    "authorization,x-supabase-access-token"
                ),
            },
        )
        blocked = self.client.options(
            "/api/models",
            headers={
                "Origin": "https://example.invalid",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": (
                    "authorization,x-supabase-access-token"
                ),
            },
        )
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(blocked.status_code, 400)

    def test_account_delete_cors_preflight_allows_auth_headers(self):
        response = self.client.options(
            "/api/account",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "DELETE",
                "Access-Control-Request-Headers": (
                    "authorization,content-type,x-supabase-access-token"
                ),
            },
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers.get("access-control-allow-origin"), "http://localhost:3000")

    def test_chat_updates_and_feature_defaults_are_validated(self):
        self.assertNotIn("is_archived", UpdateChatRequest.model_fields)
        self.assertNotIn("system_prompt", UpdateChatRequest.model_fields)
        self.assertNotIn("system_prompt", ChatStreamRequest.model_fields)
        self.assertNotIn("response_tone", ChatStreamRequest.model_fields)
        self.assertNotIn("response_length", ChatStreamRequest.model_fields)
        request = ChatStreamRequest(message="Explain this briefly")
        self.assertTrue(request.enable_web_search)
        self.assertTrue(request.enable_memory)

    def test_temporary_chat_stream_does_not_persist_messages(self):
        captured_messages = {}

        async def fake_stream(messages, model):
            captured_messages["messages"] = messages
            yield "Temporary answer."

        chat_id = "temporary-session-id"
        with (
            patch("main.db.create_chat", new=AsyncMock()) as create_chat,
            patch("main.db.get_chat", new=AsyncMock()) as get_chat,
            patch("main.db.add_message", new=AsyncMock()) as add_message,
            patch("main.db.get_messages", new=AsyncMock()) as get_messages,
            patch("main.db.delete_message", new=AsyncMock()) as delete_message,
            patch("main.stream_groq_completion", side_effect=fake_stream),
            patch("main.should_trigger_search", return_value=False),
            patch("main.auto_extract_and_learn", new=AsyncMock()) as learn,
        ):
            response = self.client.post(
                "/api/chat/stream",
                headers=self.auth_headers,
                json={
                    "message": "Current question",
                    "chat_id": chat_id,
                    "temporary": True,
                    "enable_memory": False,
                    "enable_web_search": False,
                    "history": [
                        {"id": "u1", "role": "user", "content": "Earlier question"},
                        {"id": "a1", "role": "assistant", "content": "Earlier answer"},
                    ],
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn(f'"chat_id": "{chat_id}"', response.text)
        self.assertIn("Alice", captured_messages["messages"][0]["content"])
        self.assertNotIn("Regan", captured_messages["messages"][0]["content"])
        self.assertEqual(
            [message["content"] for message in captured_messages["messages"][1:]],
            ["Earlier question", "Earlier answer", "Current question"],
        )
        create_chat.assert_not_awaited()
        get_chat.assert_not_awaited()
        add_message.assert_not_awaited()
        get_messages.assert_not_awaited()
        delete_message.assert_not_awaited()
        learn.assert_not_awaited()

    def test_saving_temporary_chat_persists_conversation_on_request(self):
        chat = {
            "id": "saved-chat",
            "title": "Saved conversation",
            "model": "openai/gpt-oss-120b",
        }
        saved_messages = [
            {"id": "message-1", "role": "user", "content": "Hello"},
            {"id": "message-2", "role": "assistant", "content": "Hi"},
        ]
        with (
            patch("main.db.create_chat", new=AsyncMock(return_value=chat)) as create_chat,
            patch("main.db.add_message", new=AsyncMock(side_effect=saved_messages)) as add_message,
        ):
            response = self.client.post(
                "/api/chats/save-temporary",
                headers=self.auth_headers,
                json={
                    "title": "Saved conversation",
                    "model": "openai/gpt-oss-120b",
                    "messages": [
                        {"role": "user", "content": "Hello"},
                        {"role": "assistant", "content": "Hi"},
                    ],
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"chat": chat, "messages": saved_messages})
        create_chat.assert_awaited_once()
        self.assertEqual(add_message.await_count, 2)

    def test_image_attachment_requires_supported_base64_image(self):
        image_bytes = b"\x89PNG\r\n\x1a\n" + b"test-image"
        image_data = "data:image/png;base64," + base64.b64encode(image_bytes).decode()
        request = ChatStreamRequest(message="Describe this", image_data=image_data)
        self.assertEqual(request.image_data, image_data)

        with self.assertRaises(ValidationError):
            ChatStreamRequest(
                message="Describe this",
                image_data="data:image/png;base64," + base64.b64encode(b"not png").decode(),
            )

        with self.assertRaises(ValidationError):
            ChatStreamRequest(message="Describe this", image_data="https://example.com/image.png")

    def test_image_chat_uses_groq_vision_model_and_multimodal_message(self):
        image_data = (
            "data:image/png;base64,"
            + base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"test-image").decode()
        )
        chat = {
            "id": "test-chat",
            "title": "Image question",
            "model": "openai/gpt-oss-120b",
        }
        saved_user_message = {
            "id": "user-message",
            "role": "user",
            "content": "What is in this image?\n\n[Image attached: photo.png]",
        }
        saved_assistant_message = {
            "id": "assistant-message",
            "role": "assistant",
            "content": "A test image.",
        }
        captured = {}

        async def fake_stream(messages, model):
            captured["messages"] = messages
            captured["model"] = model
            yield "A test image."

        with (
            patch("main.db.create_chat", new=AsyncMock(return_value=chat)),
            patch("main.db.get_chat", new=AsyncMock(return_value=chat)),
            patch("main.db.add_message", new=AsyncMock(
                side_effect=[saved_user_message, saved_assistant_message]
            )),
            patch("main.db.get_messages", new=AsyncMock(return_value=[saved_user_message])),
            patch("main.should_trigger_search", return_value=False),
            patch("main.stream_groq_completion", side_effect=fake_stream),
            patch("main.auto_extract_and_learn", new=AsyncMock(return_value=None)),
        ):
            self.client.headers.update(
                {"X-Supabase-Access-Token": "valid-test-token"}
            )
            response = self.client.post(
                "/api/chat/stream",
                headers={"Authorization": f"Bearer {SESSION_TOKEN}"},
                json={
                    "message": "What is in this image?",
                    "image_data": image_data,
                    "image_name": "photo.png",
                    "enable_memory": False,
                    "enable_web_search": False,
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn('"type": "done"', response.text)
        self.assertEqual(captured["model"], "qwen/qwen3.8-27b")
        image_message = captured["messages"][-1]
        self.assertEqual(image_message["role"], "user")
        self.assertEqual(image_message["content"][0]["text"], "What is in this image?")
        self.assertEqual(image_message["content"][1]["image_url"]["url"], image_data)


class SupabaseUserIdentityTests(unittest.IsolatedAsyncioTestCase):
    async def test_verified_user_name_comes_from_auth_metadata(self):
        response = SimpleNamespace(
            status_code=200,
            is_success=True,
            json=lambda: {
                "id": "named-user-id",
                "email": "alex@example.com",
                "user_metadata": {"full_name": "Alex Morgan"},
            },
        )
        client = SimpleNamespace(get=AsyncMock(return_value=response))

        with (
            patch("main.SUPABASE_URL", "https://supabase.example"),
            patch("main.SUPABASE_PUBLISHABLE_KEY", "publishable-test-key"),
        ):
            user = await verify_supabase_access_token("access-token", client)

        self.assertEqual(
            user,
            VerifiedSupabaseUser("named-user-id", "alex@example.com", "Alex Morgan"),
        )

    async def test_verified_user_name_falls_back_to_email_prefix(self):
        response = SimpleNamespace(
            status_code=200,
            is_success=True,
            json=lambda: {
                "id": "nameless-user-id",
                "email": "alex@example.com",
                "user_metadata": {},
            },
        )
        client = SimpleNamespace(get=AsyncMock(return_value=response))

        with (
            patch("main.SUPABASE_URL", "https://supabase.example"),
            patch("main.SUPABASE_PUBLISHABLE_KEY", "publishable-test-key"),
        ):
            user = await verify_supabase_access_token("access-token", client)

        self.assertEqual(user.name, "alex")


if __name__ == "__main__":
    unittest.main()
