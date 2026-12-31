import unittest

from app import app


class ApiTest(unittest.TestCase):
    def test_health(self):
        response = app.test_client().get("/api/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"status": "ok"})

    def test_chat_error_format(self):
        response = app.test_client().post("/api/chef/chat", json={})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json["error"]["code"], "INVALID_PROFILE")
        self.assertEqual(response.json["error"]["requestId"], response.headers["X-Request-ID"])
