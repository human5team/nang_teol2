import json
import unittest

from schemas.chat_schema import ChatError, validate_chat
from schemas.profile_schema import ProfileValidationError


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


if __name__ == "__main__":
    unittest.main()
