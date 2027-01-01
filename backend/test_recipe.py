import json
import os
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx2

from app import app
from test_scan import photo


class RecipeTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        path = Path(__file__).resolve().parents[1] / "docs" / "FridgeChef-v1.3.openapi.json"
        op = json.loads(path.read_text(encoding="utf8"))["paths"]["/api/scan"]["post"]
        self.payload = op["requestBody"]["content"]["application/json"]["examples"]["override"]["value"]
        example = op["responses"]["200"]["content"]["application/json"]["examples"]["success"]["value"]
        self.recipes = example["recipes"]
        for item in self.recipes:
            del item["id"]
        self.output = dict(status="OK", overview=example["overview"], recipes=self.recipes)
        self.enterContext(patch.dict(os.environ, GEMINI_API_KEY="test-only"))
        self.send = self.enterContext(patch.object(httpx2.Client, "send"))

    def post(self, payload=None):
        def respond(request, **kwargs):
            body = json.loads(request.content)
            self.assertFalse(body["store"])
            inputs = body["input"][0]["content"]
            if len(inputs) == 2:
                output = {"recognizedIngredients": self.payload["ingredientsOverride"]}
            else:
                self.assertNotIn("profile-solo", inputs[0]["text"])
                self.assertIn("우유", inputs[0]["text"])
                output = self.output
            content = [{"type": "text", "text": json.dumps(output)}]
            data = {"id": "test", "status": "completed",
                    "steps": [{"type": "model_output", "content": content}]}
            return httpx2.Response(200, json=data, request=request)

        self.send.side_effect = respond
        return self.client.post("/api/scan", json=payload or self.payload)

    def test_photo_and_override(self):
        for payload, count in [(self.payload, 1), (dict(photo(), profile=self.payload["profile"]), 2)]:
            self.send.reset_mock()
            response = self.post(payload)
            self.assertEqual(response.status_code, 200, response.json)
            self.assertEqual(self.send.call_count, count)
            self.assertEqual(response.json["recognizedIngredients"], self.payload["ingredientsOverride"])
            self.assertIn("오이", response.json["allergyCheckNote"])
            self.assertEqual(len({r["id"] for r in response.json["recipes"]}), 3)

    def test_no_match(self):
        self.output.update(status="NO_MATCH", recipes=[])
        response = self.post()
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json["error"]["code"], "NO_MATCH")

    def test_exclusion_notice_only_relaxes_overview(self):
        self.output["overview"] = "우유를 제외한 요리입니다."
        self.assertEqual(self.post().status_code, 200)
        self.output["overview"] = "우유를 넣으세요."
        self.assertEqual(self.post().json["error"]["code"], "AI_CONSTRAINT_FAILED")
        self.output["overview"] = "우유를 제외한 요리입니다."
        self.recipes[0]["steps"] = ["우유 없는 요리를 만드세요."]
        self.assertEqual(self.post().json["error"]["code"], "AI_CONSTRAINT_FAILED")

    def test_generation_schema_and_exclusion_payload(self):
        self.assertEqual(self.post().status_code, 200)
        body = json.loads(self.send.call_args.args[0].content)
        schema = body["response_format"]["schema"]
        self.assertNotIn('"maxItems"', json.dumps(schema))
        self.assertNotIn('"minItems"', json.dumps(schema))
        prompt = body["input"][0]["content"][0]["text"]
        payload = json.loads(prompt.split("\n")[-1])
        self.assertIn("버터", payload["excludedTerms"])
        self.assertNotIn("name", payload["profile"])
        # Sending a simpler schema must not weaken server-side array bounds.
        self.recipes[0]["steps"] = ["볶으세요."] * 31
        self.assertEqual(self.post().json["error"]["code"], "AI_INVALID_OUTPUT")

    def test_invalid_output(self):
        for change in ({"title": "매콤 두부구이"}, {"steps": []}, {"cookTime": "0분"},
                       {"servings": True}, {"seasonings": [{"name": "간장"}]}):
            with self.subTest(change=change), patch.dict(self.recipes[2], change):
                self.assertEqual(self.post().json["error"]["code"], "AI_INVALID_OUTPUT")
        self.recipes.pop()
        self.assertEqual(self.post().json["error"]["code"], "AI_INVALID_OUTPUT")

    def test_mismatch_rejects_entire_result(self):
        for change in ({"servings": 2}, {"spiceLevel": "순한맛"}, {"applianceUsed": "오븐"},
                       {"usedIngredients": ["당근 1개"]}, {"steps": ["오이를 넣으세요"]},
                       {"seasonings": [{"name": "버터", "amount": "1큰술"}]}):
            with self.subTest(change=change), patch.dict(self.recipes[2], change):
                response = self.post()
                self.assertEqual(response.status_code, 502)
                self.assertEqual(response.json["error"]["code"], "AI_CONSTRAINT_FAILED")
                self.assertNotIn("recipes", response.json)
