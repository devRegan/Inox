import unittest

from fastapi.testclient import TestClient

from main import SESSION_TOKEN, app


class LocalApiSecurityTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_api_routes_require_local_session_token(self):
        self.assertEqual(self.client.get("/api/models").status_code, 401)
        response = self.client.get(
            "/api/models",
            headers={"Authorization": f"Bearer {SESSION_TOKEN}"},
        )
        self.assertEqual(response.status_code, 200)

    def test_session_token_requires_frontend_origin(self):
        self.assertEqual(self.client.get("/api/session").status_code, 403)
        response = self.client.get(
            "/api/session",
            headers={"Origin": "http://localhost:3000"},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["token"], SESSION_TOKEN)

    def test_cors_preflight_allows_only_local_frontend(self):
        allowed = self.client.options(
            "/api/models",
            headers={
                "Origin": "http://localhost:3000",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        blocked = self.client.options(
            "/api/models",
            headers={
                "Origin": "https://example.invalid",
                "Access-Control-Request-Method": "GET",
                "Access-Control-Request-Headers": "authorization",
            },
        )
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(blocked.status_code, 400)


if __name__ == "__main__":
    unittest.main()
