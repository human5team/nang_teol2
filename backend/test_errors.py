import unittest
from unittest.mock import patch

import app as app_module
from app import app
from services.ingredient_service import RecognitionError

SECRET = "비밀질문"
PROFILE = {
    "id": "one", "name": "비밀이름", "servings": 1, "spiceLevel": "보통맛",
    "allergies": None, "dislikes": None, "appliances": ["프라이팬"], "memo": "비밀메모",
}


class ErrorAndLogTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def call(self, method, path, **options):
        with self.assertLogs(app.logger, "INFO") as logs:
            response = self.client.open(path, method=method, **options)
        return response, "\n".join(logs.output)

    def check(self, response, status, code):
        self.assertEqual(response.status_code, status)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        error = response.get_json()["error"]
        self.assertEqual(error["code"], code)
        self.assertIsNone(error["field"])
        self.assertEqual(error["requestId"], response.headers["X-Request-ID"])

    def test_unknown_path(self):
        response, log = self.call("GET", f"/api/nothing?q={SECRET}")
        self.check(response, 404, "NOT_FOUND")
        self.assertRegex(log, r"id=[0-9a-f]{32} path='/api/nothing' status=404 ms=\d+ code=NOT_FOUND")
        self.assertNotIn(SECRET, log)

    def test_wrong_method(self):
        for path in ("/api/chef/chat", "/api/scan"):
            with self.subTest(path=path):
                response, _ = self.call("GET", path)
                self.check(response, 405, "METHOD_NOT_ALLOWED")
                self.assertIn("POST", response.headers["Allow"])

    def test_unexpected_error_hides_details(self):
        for path, name in (("/api/chef/chat", "validate_chat"), ("/api/scan", "validate_scan")):
            with self.subTest(path=path), patch.object(app_module, name, side_effect=ValueError(SECRET)):
                response, log = self.call("POST", path, json={})
                self.check(response, 500, "INTERNAL_ERROR")
                self.assertNotIn(SECRET, response.get_data(as_text=True) + log)
                self.assertIn("type=ValueError", log)

    def test_success_and_ai_error_logs_have_no_personal_data(self):
        body = {"profile": PROFILE, "messages": [{"role": "user", "text": SECRET}]}
        failure = RecognitionError(502, "AI_CONSTRAINT_FAILED", "비밀답변")
        for result, status, code in ((["비밀답변"], 200, "-"), (failure, 502, "AI_CONSTRAINT_FAILED")):
            with self.subTest(status=status), patch.object(app_module, "generate_reply", side_effect=result):
                response, log = self.call("POST", "/api/chef/chat", json=body)
                self.assertEqual(response.status_code, status, response.get_data(as_text=True))
                self.assertIn(f"status={status}", log)
                self.assertIn(f"code={code}", log)
                self.assertNotIn("비밀", log)

    def test_line_break_cannot_forge_a_log_line(self):
        _, log = self.call("GET", "/api/x%0Arequest%20id=fake")
        self.assertEqual(len(log.splitlines()), 1)


if __name__ == "__main__":
    unittest.main()
