import unittest

from schemas.profile_schema import ProfileValidationError, validate_profile
from services.safety_service import ExclusionViolationError, check_exclusions


class ProfileTests(unittest.TestCase):
    def setUp(self):
        self.p = dict(id="one", name=" 자취 ", servings=1, allergies=None,
                      dislikes=[], appliances=["전자레인지"], spiceLevel="매운맛")

    def test_normalization_and_states(self):
        for value in (None, [], ["우유"]):
            raw = dict(self.p, allergies=value)
            saved = validate_profile(raw)
            self.assertEqual(saved["allergies"], value)
            self.assertEqual(saved["name"], "자취")
            self.assertEqual(raw["name"], " 자취 ")
        for key in self.p:
            with self.assertRaises(ProfileValidationError) as err:
                validate_profile({k: v for k, v in self.p.items() if k != key})
            self.assertEqual(err.exception.field, "/profile/" + key)

    def test_boundaries(self):
        validate_profile(dict(self.p, servings=8, memo="가"*500, name="가"*30,
                              allergies=[str(i) for i in range(30)]))
        for change in [dict(servings=v) for v in (0, 9, True, "1", 1.5)] + [
            dict(name=" "), dict(name="가"*31), dict(spiceLevel="중간"),
            dict(dislikes=["오이", " 오이 "]), dict(appliances=None),
            dict(allergies=["a"*41]), dict(memo="a"*501), dict(extra=1),
            dict(dislikes=[str(i) for i in range(31)]),
        ]:
            with self.subTest(change=change), self.assertRaises(ProfileValidationError):
                validate_profile({**self.p, **change})

    def test_chat_exclusions(self):
        check_exclusions(self.p, "새우젓을 넣으세요", "chat")
        self.p.update(allergies=["갑각류"], dislikes=["오이"])
        check_exclusions(self.p, "오이는 제외했습니다. 가볍게 섞어 주세요.", "chat")
        for text in ("오이를 넣으세요", "오이는 제외했습니다. 오이를 넣으세요",
                     "새우젓 한 술", "굴 소스 사용", "게맛살", "게를 삶으세요"):
            with self.subTest(text=text), self.assertRaises(ExclusionViolationError):
                check_exclusions(self.p, text, "chat")

    def test_scan_scope(self):
        self.p.update(dislikes=["오이"])
        recipe = dict(title="두부", summary="무침", chefTip="잘 섞기", usedIngredients=["두부"],
                      extraIngredients=[], steps=["섞는다"], seasonings=[], substitutions=[])
        result = dict(recognizedIngredients=["오이"], allergyCheckNote="오이는 제외",
                      overview="두부 요리", recipes=[recipe])
        check_exclusions(self.p, result, "scan")
        for patch in [dict(steps=["오이를 넣는다"]), dict(extraIngredients=["오이"]),
                      dict(seasonings=[dict(name="오이", amount="1개")]),
                      dict(substitutions=[dict(alternative="오이", reason="대체")])]:
            with self.assertRaises(ExclusionViolationError):
                check_exclusions(self.p, dict(result, recipes=[recipe, recipe, recipe | patch]), "scan")
