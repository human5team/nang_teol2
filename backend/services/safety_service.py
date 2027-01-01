"""Conservative text checks for already schema-validated chat and scan responses."""

import re
import unicodedata

# Raw foods, seasonings and processed foods that commonly contain each allergen.
RELATED = {
    "갑각류": ("게", "새우", "꽃게", "대게", "홍게", "게살", "게맛살", "게장", "게딱지", "가재", "대하",
            "랍스터", "랍스타", "바닷가재", "크랩", "쉬림프", "크릴", "굴소스", "액젓", "젓갈",
            "shrimp", "crab", "lobster"),
    "우유": ("유제품", "분유", "연유", "유청", "버터", "치즈", "요거트", "요구르트", "크림", "생크림",
           "모차렐라", "모짜렐라", "파르메산", "리코타", "마스카포네", "라떼", "milk"),
    "달걀": ("계란", "메추리알", "난백", "난황", "흰자", "노른자", "지단", "수란", "오믈렛",
           "스크램블", "머랭", "마요네즈", "타르타르", "egg"),
    "땅콩": ("피넛", "peanut"),
    "견과류": ("견과", "아몬드", "호두", "캐슈", "캐슈넛", "피스타치오", "잣", "피칸", "마카다미아",
            "헤이즐넛", "브라질너트", "땅콩"),
    "밀": ("밀가루", "소맥", "글루텐", "빵", "빵가루", "부침가루", "튀김가루", "국수", "소면", "우동",
          "라면", "쫄면", "짜장면", "짬뽕", "파스타", "스파게티", "마카로니", "쿠스쿠스", "수제비",
          "만두", "또띠아", "토르티야", "크래커", "비스킷", "과자", "케이크", "시리얼", "카레", "어묵",
          "간장", "고추장", "된장", "쌈장", "춘장", "굴소스", "wheat"),
    "대두": ("콩", "콩가루", "콩나물", "콩기름", "두부", "유부", "비지", "두유", "낫토", "템페",
           "간장", "고추장", "된장", "쌈장", "청국장", "춘장", "두반장", "미소", "굴소스", "쯔유",
           "데리야끼", "데리야키", "soy"),
    "조개류": ("조개", "굴", "바지락", "홍합", "꼬막", "가리비", "관자", "전복", "소라", "골뱅이",
            "재첩", "동죽", "굴소스", "젓갈"),
    "생선": ("멸치", "참치", "연어", "고등어", "갈치", "명태", "동태", "황태", "북어", "코다리", "가자미",
           "광어", "우럭", "도미", "장어", "삼치", "꽁치", "정어리", "조기", "굴비", "대구", "아귀",
           "명란", "가쓰오부시", "가다랑어", "까나리", "앤초비", "안초비", "액젓", "젓갈", "피시소스",
           "피쉬소스", "쯔유", "어묵", "맛살"),
}
ALIASES = {"계란": "달걀", "유제품": "우유", "콩": "대두", "밀가루": "밀", "조개": "조개류",
           "견과": "견과류", "갑각": "갑각류"}

# Short names that also appear inside everyday words. A match counts only if "food" matched,
# or if the pattern has no such group.
_START = r"(?<![가-힣])"
AMBIGUOUS = {name: re.compile(pattern) for name, pattern in {
    # Not "넣는 게 좋아요" (the thing to do).
    "게": _START + r"게(?!\s+(?:더\s*|가장\s*|제일\s*)?(?:좋|낫|없|아니|중요|맛있|편|쉬|안전|있(?!으면|다면)))"
          r"(?=를|가|는|로|와|도|육수|국물|찜|탕|[\s,.)]|$)",
    # Not "국물에 대하여".
    "대하": _START + r"대하(?!여|는|면|기|고|게|지|듯)",
    # Not "간장이라면" (if it is).
    "라면": r"(?:(?<![가-힣a-z0-9'\"’”)\]])|컵|봉지|신|짜장|비빔|떡)라면",
    # Not "밀폐", "밀봉", "밀어서", "밀대로", "정밀".
    "밀": r"(?<![비오조긴친정세은])밀(?!폐|봉|착|어(?!묵)|대[로를])",
    # Not "땅콩", "홍콩", "콩팥".
    "콩": r"(?<![땅홍])콩(?!팥)",
    # Not "굴리다" or "굴비".
    "굴": r"(?:" + _START + r"|생|깐|훈제)굴(?!리|려|러|린|릴|곡|절|비|뚝)",
    "소라": _START + r"소라",
    "연유": _START + r"연유",
    "지단": _START + r"지단",
    "수란": _START + r"수란",
    "유부": _START + r"유부",
    "비지": r"(?:" + _START + r"|콩)비지",
    "미소": _START + r"미소(?=\s*(?:된장|국|장|소스|페이스트))",
    "도미": _START + r"도미(?!노)",
    "아귀": _START + r"아귀",
    "대구": _START + r"대구(?!시|광역)",
    "조기": _START + r"조기(?=를|는|와|도|구이|찜|조림|매운탕|[\s,.)]|$)",
    # Counting words come first: "두 가지", "여러 가지" are not eggplants.
    "가지": _START + r"(?:(?:한|두|세|네|다섯|여섯|몇|여러|각|이|그|저)\s*가지|[0-9]\s*가지"
            r"|(?P<food>가지)(?!고|런|치기|각색))",
    "고수": _START + r"고수(?!하|익)",
}.items()}
REMOVAL = re.compile(r"(?:은|는|을|를)?(?:제외했습니다|제외합니다|빼세요|넣지마세요|사용하지마세요)")

# Chat replies may name an excluded food only to leave it out, replace it or warn about it.
# The text right after the food decides. Spaces are removed and ◇ stands for another excluded
# food, which is also judged on its own.
# "새우젓 대신 국간장을" is safe, but "새우젓을 대신 넣으세요" recommends the excluded food.
# So "대신" must follow the food directly, and a replacement must come after it.
# Only the same line counts: "- 새우" followed by a line "없는 재료는 빼세요" still lists 새우.
# A comma does not join foods because "새우, 게 대신 버섯" can be a list that includes 새우.
CHAT_MENTION = re.compile(r"""
    (?:젓|살|가루|육수)?['"’”)]*
    (?:(?:이나|나|와|과|이랑|랑|및|또는|혹은|\()◇['"’”)]*)*
    (?:
        # Words that recommend nothing, up to a word that rules the food out or asks to check.
        (?:이나|나|와|과|또는|이|가|은|는|을|를|의|도|등|류|들|성분|유래|관련|함유|제품|식품
          |제외|모든|전혀|포함된|들어간|[()◇]){0,10}
        (?:
            없는 | 없이(?!는) | 뺀 | 빼세요 | 안들어간 | 무첨가 | 피하세요 | 피해주세요
          | 제외(?:했|합니다|하고|한|된|\)|$)
          | (?:포함되|함유되|들어가|(?:포함되어|포함돼|함유되어|들어)있)지않(?!으면)
          | (?:넣지|사용하지|쓰지)(?:마세요|말고|않(?!으면))
          | (?:(?:사용|활용|섭취)할|쓸|먹을)수없
          | (?:포함|함유|들어)[가-힣]{0,4}(?:는지|여부)
        )
      | 알레르기 | 알러지 | 프리(?!타타|믹스)
      | 대체(?:양념|재료|식품|식재료|소스|품|요리|레시피|방법|법)
      | (?:파스타|볶음|찌개|조림|구이|요리|소스)?(?:느낌|처럼|같은(?:질감|식감|느낌|부드러))
      | (?:[\d./\u2044~]+(?:큰술|작은술|스푼|컵|g|ml|개|마리))?
        대신에?,?
        (?:(?:활용|사용|대체)(?:가능한|할수있는) | 쓸수있는 | (?!넣|쓰|써|사용|활용|이용|추가|곁들|다져
          |갈아|볶아|끓여|풀어|조금|약간|살짝|소량|적당|한|반|그대로|따로|바로|새로|함께|같이)
        [가-힣,/()]{1,30}?(?:을|를|으로|로|\d))
    )
""", re.VERBOSE)


class ExclusionViolationError(ValueError):
    code = "AI_CONSTRAINT_FAILED"
    status = 502
    field = None

    def __init__(self):
        super().__init__("추천 조건을 확인할 수 없어 결과를 표시하지 않았습니다.")


def _plain(text):
    """Remove markdown marks but keep spaces, which separate "모두 부어" from "두부"."""
    return re.sub(r"[*_#\u200b]+", "", unicodedata.normalize("NFKC", text).casefold())


def _squeeze(text):
    return re.sub(r"\s+", "", text)


def _instructions(content, kind):
    if kind == "chat":
        yield content
    elif kind == "scan":
        # Recognition and exclusion notices are not recipe ingredients.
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
        name = _squeeze(_plain(item)).removesuffix("알레르기").removesuffix("알러지")
        if name:
            terms.add(name)
            group = ALIASES.get(name, name)
            if group in RELATED:
                terms.update((group, *RELATED[group]))
    return terms


def _spans(term, text):
    pattern = AMBIGUOUS.get(term)
    if pattern is None:
        contiguous = re.escape(term)
        if len(term) < 3:
            pattern = re.compile(contiguous)
        else:
            # Longer names may be written with a space: "굴 소스".
            spaced = r"\s*".join(map(re.escape, term))
            pattern = re.compile(f"{contiguous}|{_START}{spaced}")
    for match in pattern.finditer(text):
        if "food" not in pattern.groupindex or match["food"]:
            yield match.span()


def _check_text(text, terms, kind):
    text = _plain(text)
    found = {span for term in terms for span in _spans(term, text)}
    # "콩" inside "콩나물" is judged once, as "콩나물".
    spans = sorted((start, end) for start, end in found
                   if not any(a <= start and end <= b and (a, b) != (start, end) for a, b in found))
    marked = ""  # The text after the current food, with other excluded foods as ◇.
    following = len(text)
    for start, end in reversed(spans):
        marked = text[end:following] + marked
        # Rice noodles are the usual replacement for wheat noodles.
        rice = kind == "chat" and text[start:end] == "국수" and text[:start].endswith("쌀")
        if not (rice or REMOVAL.match(_squeeze(text[end:]))
                or kind == "chat" and CHAT_MENTION.match(_squeeze(marked.split("\n", 1)[0]))):
            raise ExclusionViolationError()
        marked = ("쌀국수" if rice else "◇") + marked
        following = start


def check_exclusions(profile: dict, content: str | dict, kind: str) -> None:
    """Call after structural validation. Raises on a possible unsafe recommendation."""
    terms = excluded_terms(profile)
    if kind == "scan":
        _check_text(content["overview"], terms, "chat")
    for text in _instructions(content, kind):
        _check_text(text, terms, kind)
