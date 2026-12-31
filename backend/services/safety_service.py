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

# Chat replies may name an excluded food only to leave it out or replace it.
# "새우젓 대신 국간장을" is safe, but "새우젓을 대신 넣으세요" recommends the excluded food.
# So "대신" must follow the food directly, and a replacement must come after it.
CHAT_MENTION = re.compile(r"""
    (?:젓|살|가루|육수)?['"’”)]*
    (?:
        (?:알레르기|알러지)
      | (?:은|는|을|를)?(?:
            제외(?:했습니다|합니다|했어요|하고) | 빼세요 | 피하세요 | 피해주세요
          | (?:넣지|사용하지|쓰지)(?:마세요|말고|않(?:습니다|았습니다|아요|았어요|고))
        )
      | 없이(?!는)
      | (?:[\d./\u2044~]+(?:큰술|작은술|스푼|컵|g|ml|개|마리))?
        대신에?,?
        (?!넣|쓰|써|사용|활용|이용|추가|곁들|다져|갈아|볶아|끓여|풀어
          |조금|약간|살짝|소량|적당|한|반|그대로|따로|바로|새로|함께|같이)
        [가-힣,/]{1,20}?(?:을|를|으로|로|\d)
    )
""", re.VERBOSE)
# Everyday words that contain a food name: 얇게 살짝, 밀폐 용기, 밀봉.
FALSE_FRIENDS = {"게살": ("짝",), "밀": ("폐", "봉")}
CRAB = re.compile(r"(?:^|[\s,])게(?=(?:를|가|는|로|육수|국물|\s|$))")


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


def excluded_terms(profile: dict) -> set[str]:
    terms = set()
    for item in (profile["allergies"] or []) + (profile["dislikes"] or []):
        name = _normalize(item).removesuffix("알레르기").removesuffix("알러지")
        if name:
            terms.add(name)
            terms.update(RELATED.get(name, ()))
    return terms


def _allowed(term, tail, kind):
    if REMOVAL.match(tail):
        return True
    return kind == "chat" and bool(tail.startswith(FALSE_FRIENDS.get(term, ()))
                                   or CHAT_MENTION.match(tail))


def check_exclusions(profile: dict, content: str | dict, kind: str) -> None:
    """Call after structural validation. Raises on a possible unsafe recommendation."""
    terms = excluded_terms(profile)
    for text in _instructions(content, kind):
        normalized = _normalize(text)
        for term in terms:
            for match in re.finditer(re.escape(term), normalized):
                if not _allowed(term, normalized[match.end():], kind):
                    raise ExclusionViolationError()
        if "갑각류" in terms:
            for match in CRAB.finditer(text):
                if kind != "chat" or not CHAT_MENTION.match(_normalize(text[match.end():])):
                    raise ExclusionViolationError()
