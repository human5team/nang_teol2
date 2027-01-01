import json
import os
import unittest
from unittest.mock import patch

import httpx2

from app import app
from schemas.chat_schema import ChatError, validate_chat
from schemas.profile_schema import ProfileValidationError
from services.chat_service import generate_reply
from services.gemini_service import RecognitionError
from services.safety_service import ExclusionViolationError, check_exclusions


def turn(text="질문", role="user"):
    return {"role": role, "text": text}


class ChatRequestTests(unittest.TestCase):
    def setUp(self):
        self.profile = dict(id="one", name="자취", servings=1, allergies=None,
                            dislikes=[], appliances=["전자레인지"], spiceLevel="매운맛")
        self.recipe = dict(
            id="recipe-1", title="두부구이", summary="구운 두부", cookTime="15분",
            difficulty="쉬움", servings=1, spiceLevel="매운맛", applianceUsed="전자레인지",
            usedIngredients=["두부 1모"], extraIngredients=[],
            seasonings=[dict(name="간장", amount="1작은술")],
            substitutions=[dict(original="간장", alternative="소금", reason="간 맞추기")],
            steps=["두부를 데운다."], chefTip="물기를 닦으세요.")

    def validate(self, **changes):
        data = {"profile": self.profile, "messages": [turn()], **changes}
        return validate_chat(json.dumps(data).encode(), "application/json")

    def assert_error(self, code, field, **changes):
        with self.assertRaises(ChatError) as err:
            self.validate(**changes)
        self.assertEqual((err.exception.code, err.exception.field, err.exception.status),
                         (code, field, 400))

    def test_valid_request(self):
        profile, messages, context = self.validate(messages=[turn("  첫 줄\n둘째 줄  ")])
        self.assertEqual(profile, self.profile)
        self.assertEqual(messages, [turn("첫 줄\n둘째 줄")])
        self.assertIsNone(context)
        self.assertEqual(self.validate(recipeContext=self.recipe)[2], self.recipe)

    def test_keeps_last_14_after_checking_all(self):
        items = [turn(str(i), "assistant" if i % 2 == 0 else "user") for i in range(40)]
        self.assertEqual(self.validate(messages=items)[1], items[-14:])
        items[0] = turn(" ")
        self.assert_error("INVALID_MESSAGES", "/messages/0/text", messages=items)

    def test_message_limits(self):
        self.validate(messages=[turn("가" * 8000)])
        for messages, field in [
            (None, "/messages"), ([], "/messages"), ("질문", "/messages"),
            ([turn()] * 41, "/messages"),
            (["질문"], "/messages/0"), ([{"role": "user"}], "/messages/0"),
            ([dict(turn(), id="1")], "/messages/0"),
            ([turn(role="system")], "/messages/0/role"),
            ([turn(role=["user"])], "/messages/0/role"),
            ([turn(" \n ")], "/messages/0/text"), ([turn(1)], "/messages/0/text"),
            ([turn("가" * 8001)], "/messages/0/text"),
            ([turn(), turn("답변", "assistant")], "/messages/1/role"),
        ]:
            with self.subTest(field=field, messages=str(messages)[:60]):
                self.assert_error("INVALID_MESSAGES", field, messages=messages)

    def test_recipe_context(self):
        missing_id = {k: v for k, v in self.recipe.items() if k != "id"}
        for context, field in [
            (None, "/recipeContext"), ([], "/recipeContext"),
            (missing_id, "/recipeContext/id"),
            (dict(self.recipe, extra=1), "/recipeContext"),
            (dict(self.recipe, servings="1"), "/recipeContext/servings"),
            (dict(self.recipe, servings=True), "/recipeContext/servings"),
            (dict(self.recipe, steps=["굽는다", " "]), "/recipeContext/steps/1"),
            (dict(self.recipe, seasonings=[dict(name="간장")]),
             "/recipeContext/seasonings/0/amount"),
        ]:
            with self.subTest(field=field, context=str(context)[:60]):
                self.assert_error("INVALID_CONTEXT", field, recipeContext=context)

    def test_body_and_check_order(self):
        for body in (b"", b"{", b"\xff"):
            with self.subTest(body=body), self.assertRaises(ChatError) as err:
                validate_chat(body, "application/json")
            self.assertEqual(err.exception.code, "INVALID_JSON")
        with self.assertRaises(ChatError) as err:
            validate_chat(b"{", "text/plain")
        self.assertEqual((err.exception.code, err.exception.status),
                         ("UNSUPPORTED_MEDIA_TYPE", 415))
        with self.assertRaises(ChatError) as err:
            validate_chat(b"[]", "application/json")
        self.assertEqual(err.exception.code, "INVALID_FIELD")
        self.assert_error("INVALID_FIELD", None, extra=1, profile=None)
        # The profile is checked before messages.
        with self.assertRaises(ProfileValidationError):
            self.validate(profile=None, messages=[])
        # Messages are checked before the recipe.
        self.assert_error("INVALID_MESSAGES", "/messages", messages=[], recipeContext=None)


class ChatSafetyTests(unittest.TestCase):
    def check(self, text, *allergies, kind="chat"):
        check_exclusions({"allergies": list(allergies), "dislikes": None}, text, kind)

    def test_allows_replacing_or_leaving_out(self):
        for text in ("새우젓 대신 국간장을 쓰세요.", "**새우젓** 대신 국간장 1작은술",
                     "새우젓 1작은술 대신 국간장 1/2작은술을 넣으세요.",
                     "‘굴소스’ 대신에 진간장이나 소금으로 간하세요.",
                     "갑각류 알레르기를 고려했어요.", "새우젓은 제외했습니다.",
                     "새우 없이 끓이세요.", "액젓은 넣지 말고 소금을 쓰세요.",
                     "게 대신 버섯을 넣으세요.", "두부를 얇게 살짝 구우세요."):
            with self.subTest(text=text):
                self.check(text, "갑각류")
        self.check("밀폐 용기에 담거나 밀봉하세요.", "밀")

    def test_blocks_recommendations(self):
        for text in ("간장이 없으면 새우젓을 대신 넣으세요.", "새우젓 대신 넣으세요.",
                     "새우젓 대신 조금 넣으세요.", "새우젓 대신 그대로 쓰세요.",
                     "국간장 대신 새우젓을 쓰세요.", "새우젓 대신 액젓을 쓰세요.",
                     "새우젓 대신 국간장을 쓰고 새우를 볶으세요.",
                     "새우에 간장 대신 소금을 뿌리세요.", "새우 없이는 맛이 없어요.",
                     "꽃게 살짝 데치기", "게살 살짝 볶기", "게를 삶으세요."):
            with self.subTest(text=text), self.assertRaises(ExclusionViolationError):
                self.check(text, "갑각류")
        with self.assertRaises(ExclusionViolationError):
            self.check("밀 대신 밀가루를 쓰세요.", "밀")

    def test_blocks_hidden_ingredients(self):
        for allergy, foods in {
            "갑각류": "새우 새우젓 굴소스 게맛살 까나리액젓 가재 대하 젓갈",
            "우유": "버터 치즈 크림 연유 요거트", "달걀": "계란 메추리알 지단 노른자 마요네즈",
            "땅콩": "땅콩버터 피넛버터", "견과류": "아몬드 피칸 마카다미아 땅콩 잣",
            "밀": "밀가루 통밀 국수 라면 컵라면 파스타 식빵 부침가루 만두 간장 국간장 고추장 된장",
            "대두": "두부 순두부 고추장 쌈장 청국장 콩나물 콩 유부 두유 간장",
            "조개류": "조개 굴 생굴 굴전 꼬막 바지락 굴소스",
            "생선": "갈치 명태 황태 조기 대구 가쓰오부시 참치 어묵",
        }.items():
            for food in foods.split():
                for text in (f"{food} 1큰술을 넣으세요.", f"- **{food}** 조금"):
                    with self.subTest(allergy=allergy, text=text), \
                            self.assertRaises(ExclusionViolationError):
                        self.check(text, allergy)
        for name in ("계란", "콩", "밀가루", "우유 알레르기"):
            with self.subTest(name=name), self.assertRaises(ExclusionViolationError):
                self.check({"계란": "달걀", "콩": "두부", "밀가루": "국수"}.get(name, "치즈") + " 추가", name)

    def test_allows_everyday_words(self):
        for allergy, text in [
            ("밀", "매운 음식이라면 물을 더하세요."), ("밀", "반죽을 밀어서 밀폐 용기에 담으세요."),
            ("대두", "양념을 모두 부어 약불을 모두 유지하세요."), ("대두", "땅콩을 뿌리고 미소를 지으세요."),
            ("조개류", "팬을 굴리며 익히세요."), ("생선", "맛에 대하여 조기에 확인하세요."),
            ("갑각류", "물을 먼저 넣는 게 좋아요."), ("갑각류", "두껍게 장식하고 가볍게 섞으세요."),
            ("갑각류", "국물에 대하여 설명할 게 없어요."), ("달걀", "10분까지 단단히 누르세요."),
            ("가지", "두 가지 방법과 여러 가지 채소, 3가지 양념이 있어요."), ("고수", "불 세기를 고수하세요."),
        ]:
            for kind, content in (("chat", text), ("scan", {"overview": text, "recipes": []})):
                with self.subTest(text=text, kind=kind):
                    self.check(content, allergy, kind=kind)
        for text in ("가지를 볶으세요.", "두부 1모, 가지 1개", "신선한 가지를 써세요."):
            with self.subTest(text=text), self.assertRaises(ExclusionViolationError):
                self.check(text, "가지")
        for text in ("신선한 게를 삶으세요.", "게 1마리", "게가 익으면"):
            with self.subTest(text=text), self.assertRaises(ExclusionViolationError):
                self.check(text, "갑각류")
        self.check("고추장 대신 고춧가루를 쓰세요. 콩나물 대신 숙주를 넣으세요.", "대두")

    # Wording taken from real Gemini replies that were safe but had been blocked.
    SAFE_MENTIONS = [
        ("밀", "간장 대체 양념"), ("밀", "글루텐 프리 두부조림"), ("밀", "밀가루 없는 두부조림 양념장"),
        ("밀", "밀 성분이 없는 양념"), ("밀", "밀 성분이 포함되지 않았는지 확인하세요."),
        ("밀", "밀(글루텐) 없는 요리"), ("달걀", "달걀 없는 간단 볶음밥"),
        ("대두", "시금치나물 무침 (대두 성분 제외)"), ("우유", "크림파스타 느낌을 내요."),
        ("우유", "우유와 유제품 대신 고소한 맛을 내는 감자를 쓰세요."),
        ("우유", "우유가 들어 있는지 확인하세요."),
        ("밀", "시판 소스에 밀이나 제외 식품이 포함되지 않았는지 확인하세요."),
        ("밀", "밀 유래 성분이 포함되어 있지 않은지 확인하세요."), ("밀", "제외 식품(밀 등)이 포함되어 있는지"),
        ("밀", "밀가루가 포함된 모든 국수류는 사용할 수 없습니다. 쌀국수를 볶으세요."),
        ("대두", "대두 관련 성분이 포함되었는지 확인하세요."),
        ("대두", "된장 대신 소금과 액젓(멸치 또는 까나리)을 활용하세요."),
        ("우유", "우유와 유제품을 사용하지 않고도 크림 같은 질감을 내요."),
        ("갑각류", "굴소스나 액젓 대신 활용 가능한 대체 양념"), ("갑각류", "새우젓 대신 쓸 수 있는 양념"),
    ]

    def test_allows_wording_of_real_replies(self):
        for allergy, text in self.SAFE_MENTIONS:
            with self.subTest(text=text):
                self.check(text, allergy)
            with self.subTest(text=text, kind="scan-overview"):
                self.check({"overview": text, "recipes": []}, allergy, kind="scan")
            with self.subTest(text=text, kind="scan-recipe"), self.assertRaises(ExclusionViolationError):
                self.check({"overview": "추천 요리", "recipes": [{"title": text}]}, allergy, kind="scan")

    def test_safe_wording_cannot_hide_a_recommendation(self):
        for allergy, text in [
            ("밀", "어간장 1큰술"), ("밀", "글루텐 프리 간장 1큰술"), ("밀", "소금을 간장으로 대체하세요."),
            ("밀", "간장 대체 양념: 된장 1큰술"), ("밀", "밀가루 없는 요리에 간장을 넣으세요."),
            ("달걀", "달걀 없는 볶음밥에 마요네즈를 뿌리세요."), ("달걀", "달걀은 제외하지 마세요."),
            ("우유", "두유를 우유로 대체하세요."), ("우유", "크림처럼 진한 치즈를 넣으세요."),
            ("우유", "치즈 풍미를 더하세요."), ("갑각류", "새우와 게를 넣으세요."),
            ("갑각류", "새우, 게 대신 버섯을 넣으세요."), ("갑각류", "새우와 간장 대신 소금을 넣으세요."),
            ("갑각류", "새우 껍질 없는 것으로 준비하세요."), ("갑각류", "새우 같은 해산물을 넣으세요."),
            ("갑각류", "새우나 버섯을 넣으세요."), ("갑각류", "새우 등을 넣고 뚜껑은 덮지 마세요."),
            ("갑각류", "새우가 들어 있지 않으면 맛이 없어요."), ("갑각류", "새우와 게 없이는 맛이 없어요."),
            ("갑각류", "새우가 들어간 요리예요."), ("갑각류", "새우를 제외한 게를 넣으세요."),
            ("갑각류", "- 새우\n없는 재료는 빼세요."), ("우유", "- 버터\n대체 재료: 마가린"),
            ("달걀", "- 달걀\n알레르기 유발 성분을 확인하세요."),
            ("밀", "쌀국수에 간장을 넣으세요."), ("밀", "잔치국수를 끓이세요."), ("갑각류", "새우젓을 대신 쓸 수 있는 요리"),
        ]:
            with self.subTest(text=text), self.assertRaises(ExclusionViolationError):
                self.check(text, allergy)

    def test_scan_stays_strict(self):
        result = {"overview": "추천 요리", "recipes": [{"title": "새우젓 대신 국간장을 쓰세요."}]}
        with self.assertRaises(ExclusionViolationError):
            self.check(result, "갑각류", kind="scan")


class ChatReplyTests(unittest.TestCase):
    def setUp(self):
        self.profile = dict(id="secret-id", name="비밀이름", servings=2, allergies=["갑각류"],
                            dislikes=["오이"], appliances=["전자레인지"], spiceLevel="순한맛")
        self.enterContext(patch.dict(os.environ, GEMINI_API_KEY="test-only"))
        self.send = self.enterContext(patch.object(httpx2.Client, "send"))

    def reply(self, text, messages=None, recipe=None):
        def respond(request, **kwargs):
            data = {"id": "test", "status": "completed", "steps": [
                {"type": "model_output", "content": [{"type": "text", "text": text}]}]}
            return httpx2.Response(200, json=data, request=request)

        self.send.side_effect = respond
        return generate_reply(self.profile, messages or [turn()], recipe)

    def test_request_sent_to_gemini(self):
        messages = [turn("첫 질문"), turn("첫 답변", "assistant"), turn("다음 질문")]
        recipe = {"id": "recipe-id", "title": "두부구이"}
        self.assertEqual(self.reply("  국간장을 쓰세요.\n", messages, recipe), "국간장을 쓰세요.")
        raw = self.send.call_args.args[0].content
        body = json.loads(raw)
        self.assertFalse(body["store"])
        self.assertNotIn("response_format", body)
        self.assertIn("셰프", body["system_instruction"])
        self.assertIn("알레르기로 다룬다", body["system_instruction"])
        self.assertEqual([step["type"] for step in body["input"]],
                         ["user_input", "model_output", "user_input"])
        self.assertEqual(body["input"][1]["content"][0]["text"], "첫 답변")
        context, question = [part["text"] for part in body["input"][2]["content"]]
        self.assertEqual(question, "다음 질문")
        context = json.loads(context)
        self.assertEqual(context["profile"]["servings"], 2)
        self.assertEqual(context["recipe"], {"title": "두부구이"})
        self.assertLessEqual({"새우", "굴소스", "오이"}, set(context["excluded"]))
        for private in ("secret-id", "비밀이름", "recipe-id"):
            self.assertNotIn(private, json.dumps(body, ensure_ascii=False))

    def test_rejects_bad_replies(self):
        for text, code in [("오이를 넣으세요.", "AI_CONSTRAINT_FAILED"),
                           (" ", "AI_INVALID_OUTPUT"), ("가" * 8001, "AI_INVALID_OUTPUT")]:
            with self.subTest(code=code), self.assertRaises(RecognitionError) as err:
                self.reply(text)
            self.assertEqual((err.exception.status, err.exception.code), (502, code))
        self.assertEqual(len(self.reply("가" * 8000)), 8000)


class ChatApiTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()
        self.payload = {
            "profile": dict(id="one", name="자취", servings=1, allergies=["갑각류"], dislikes=None,
                            appliances=["전자레인지"], spiceLevel="매운맛"),
            "messages": [turn()],
        }
        self.enterContext(patch.dict(os.environ, GEMINI_API_KEY="test-only"))
        self.send = self.enterContext(patch.object(httpx2.Client, "send"))

    def post(self, text="국간장을 쓰세요.", status=200, headers=None):
        def respond(request, **kwargs):
            data = {"id": "test", "status": "completed", "steps": [
                {"type": "model_output", "content": [{"type": "text", "text": text}]}
            ]} if status == 200 else {"error": {"code": status, "message": "private upstream error"}}
            return httpx2.Response(status, json=data, request=request, headers=headers)

        self.send.side_effect = respond
        return self.client.post("/api/chef/chat", json=self.payload)

    def assert_error(self, response, status, code):
        self.assertEqual((response.status_code, response.json["error"]["code"]), (status, code))
        self.assertEqual(response.json["error"]["requestId"], response.headers["X-Request-ID"])
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_success(self):
        response = self.post()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json, {"reply": "국간장을 쓰세요."})
        self.assertEqual(response.headers["Cache-Control"], "no-store")

    def test_sends_last_14_of_15(self):
        self.payload["messages"] = [turn(str(i)) for i in range(15)]
        self.assertEqual(self.post().status_code, 200)
        steps = json.loads(self.send.call_args.args[0].content)["input"]
        self.assertEqual([step["content"][-1]["text"] for step in steps],
                         [str(i) for i in range(1, 15)])

    def test_invalid_requests_never_call_gemini(self):
        self.payload["messages"] = []
        response = self.post()
        self.assert_error(response, 400, "INVALID_MESSAGES")
        self.assertEqual(response.json["error"]["field"], "/messages")
        url = "/api/chef/chat"
        self.assert_error(self.client.post(url, data="{}"), 415, "UNSUPPORTED_MEDIA_TYPE")
        self.assert_error(self.client.post(url, data=b"x" * (15 * 1024 * 1024 + 1)),
                          413, "BODY_TOO_LARGE")
        self.send.assert_not_called()

    def test_missing_key(self):
        os.environ["GEMINI_API_KEY"] = ""
        self.assert_error(self.post(), 500, "AI_NOT_CONFIGURED")
        self.send.assert_not_called()

    def test_ai_errors(self):
        response = self.post("새우를 넣으세요.")
        self.assert_error(response, 502, "AI_CONSTRAINT_FAILED")
        self.assertNotIn("reply", response.json)
        for upstream, status, code in [(403, 403, "AI_PERMISSION_DENIED"), (429, 429, "RATE_LIMITED"),
                                       (500, 502, "AI_UPSTREAM_ERROR"), (504, 504, "AI_TIMEOUT")]:
            with self.subTest(upstream=upstream):
                response = self.post(status=upstream)
                self.assert_error(response, status, code)
                self.assertNotIn(b"private upstream error", response.data)
                if upstream == 429:
                    self.assertEqual(response.headers["Retry-After"], "60")
        response = self.post(status=429, headers={"Retry-After": "7"})
        self.assertEqual(response.headers["Retry-After"], "7")


if __name__ == "__main__":
    unittest.main()
