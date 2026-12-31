import json
import os
import unittest
from unittest.mock import patch

import httpx2

from app import app
from services.gemini_service import RecognitionError, generate_json
from test_scan import photo


class IngredientTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.url = "/api/scan/ingredients"
        self.payload = photo()
        self.enterContext(patch.dict(os.environ, GEMINI_API_KEY="test-only"))
        self.send = self.enterContext(patch.object(httpx2.Client, "send"))

    def respond(self, text, status=200):
        def reply(request, **kwargs):
            data = {"id": "test", "status": "completed", "steps": [
                {"type": "model_output", "content": [{"type": "text", "text": text}]}
            ]} if status == 200 else {"error": {"code": status, "message": "private upstream error"}}
            return httpx2.Response(status, json=data, request=request, headers={"Retry-After": "7"})

        self.send.side_effect = reply
        return self.client.post(self.url, json=self.payload)

    def test_sdk_wire_format_and_normalization(self):
        response = self.respond('{"recognizedIngredients":[" 두부 ","두부","오이"]}')
        self.assertEqual(response.json, {"recognizedIngredients": ["두부", "오이"]})
        request = self.send.call_args.args[0]
        body = json.loads(request.content)
        self.assertFalse(body["store"])
        self.assertEqual(body["response_format"]["mime_type"], "application/json")
        self.assertIn("schema", body["response_format"])
        self.assertEqual(body["input"][0]["content"][1]["mime_type"], "image/jpeg")
        self.assertNotIn("profile", body)

    def test_invalid_inputs_never_call_gemini(self):
        for data in (dict(self.payload, imageBase64="broken"),
                     dict(profile=self.payload["profile"], ingredientsOverride=["두부"])):
            self.assertEqual(self.client.post(self.url, json=data).status_code, 400)
        os.environ["GEMINI_API_KEY"] = ""
        self.assertEqual(self.client.post(self.url, json=self.payload).status_code, 500)
        self.send.assert_not_called()

    def test_empty_and_malformed_output(self):
        self.assertEqual(self.respond('{"recognizedIngredients":[]}').status_code, 422)
        for raw in ("", "bad", "{}", '{"recognizedIngredients":[1]}',
                    json.dumps({"recognizedIngredients": ["a"] * 31})):
            self.assertEqual(self.respond(raw).json["error"]["code"], "AI_INVALID_OUTPUT")

    def test_missing_output_text(self):
        with patch("services.gemini_service.genai.Client") as client:
            create = client.return_value.__enter__.return_value.interactions.create
            create.return_value.output_text = None
            with self.assertRaises(RecognitionError) as error:
                generate_json([], {})
            self.assertEqual((error.exception.status, error.exception.code), (502, "AI_INVALID_OUTPUT"))

    def test_upstream_errors(self):
        for status, expected in [(403, 403), (429, 429), (500, 502), (504, 504)]:
            with self.subTest(status=status):
                response = self.respond("", status)
                self.assertEqual(response.status_code, expected)
                self.assertNotIn(b"private upstream error", response.data)
                if status == 429:
                    self.assertEqual(response.headers["Retry-After"], "7")
        self.send.side_effect = httpx2.ReadTimeout("timeout")
        self.assertEqual(self.client.post(self.url, json=self.payload).status_code, 504)
