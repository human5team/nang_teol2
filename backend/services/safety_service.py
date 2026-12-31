"""Conservative text checks for already schema-validated chat and scan responses."""

import re
import unicodedata

RELATED = {
    "갑각류": ("새우", "꽃게", "대게", "홍게", "게살", "게맛살", "게장", "게딱지",
            "랍스터", "바닷가재", "크릴", "굴소스", "액젓", "shrimp", "crab", "lobster"),
    "우유": ("유제품", "분유", "버터", "치즈", "요거트", "요구르트", "생크림", "milk"),
    "달걀": ("계란", "난백", "난황", "마요네즈", "egg"),
    "견과류": ("아몬드", "호두", "캐슈넛", "피스타치오", "잣"),
    "밀": ("밀가루", "소맥", "빵가루", "wheat"),
    "대두": ("두부", "간장", "된장", "두유", "콩가루"),
    "조개류": ("바지락", "홍합", "굴소스", "가리비", "전복"),
    "생선": ("멸치", "참치", "연어", "고등어", "액젓", "어묵"),
}
REMOVAL = re.compile(r"(?:은|는|을|를)?(?:제외했습니다|제외합니다|빼세요|넣지마세요|사용하지마세요)")


class ExclusionViolationError(ValueError):
    code = "AI_CONSTRAINT_FAILED"
    status = 502
    field = None

    def __init__(self):
        super().__init__("추천 조건을 확인할 수 없어 결과를 표시하지 않았습니다.")


def _normalize(text):
    return re.sub(r"[\s*_#\u200b]+", "", unicodedata.normalize("NFKC", text).casefold())


def _instructions(content, kind):
    if kind == "chat":
        yield content
    elif kind == "scan":
        # Recognition and exclusion notices are not recipe ingredients.
        yield content["overview"]
        for recipe in content["recipes"]:
            for key in ("title", "summary", "chefTip"):
                yield recipe[key]
            for key in ("usedIngredients", "extraIngredients", "steps"):
                yield from recipe[key]
            for item in recipe["seasonings"]:
                yield item["name"]
                yield item["amount"]
            for item in recipe["substitutions"]:
                yield item["alternative"]
                yield item["reason"]
    else:
        raise ValueError("Unknown response kind")


def check_exclusions(profile: dict, content: str | dict, kind: str) -> None:
    """Call after structural validation. Raises on a possible unsafe recommendation."""
    terms = set()
    for item in (profile["allergies"] or []) + (profile["dislikes"] or []):
        name = _normalize(item).removesuffix("알레르기").removesuffix("알러지")
        if name:
            terms.add(name)
            terms.update(RELATED.get(name, ()))
    for text in _instructions(content, kind):
        normalized = _normalize(text)
        for term in terms:
            for match in re.finditer(re.escape(term), normalized):
                if not REMOVAL.match(normalized, match.end()):
                    raise ExclusionViolationError()
        if "갑각류" in terms and re.search(r"(?:^|[\s,])게(?:를|가|는|로|육수|국물|\s|$)", text):
            raise ExclusionViolationError()
