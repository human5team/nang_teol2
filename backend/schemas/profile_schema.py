"""DV-02, DV-03. Validate JSON before passing a profile to either model route."""

REQUIRED = {"id", "name", "servings", "allergies", "dislikes", "appliances", "spiceLevel"}
SPICE_LEVELS = ("순한맛", "보통맛", "매운맛", "아주 매운맛")


class ProfileValidationError(ValueError):
    code = "INVALID_PROFILE"
    status = 400

    def __init__(self, field: str):
        self.field = field
        super().__init__("프로필 필드와 선택값을 확인해 주세요.")


def validate_servings(value: object) -> int:
    if type(value) is not int or not 1 <= value <= 8:
        raise ProfileValidationError("/profile/servings")
    return value


def _text(value, field, limit):
    if not isinstance(value, str) or not 1 <= len(value.strip()) <= limit:
        raise ProfileValidationError(field)
    return value.strip()


def _items(value, key):
    if value is None and key != "appliances":
        return None
    field = "/profile/" + key
    if not isinstance(value, list) or len(value) > 30:
        raise ProfileValidationError(field)
    result = []
    for index, item in enumerate(value):
        path = f"{field}/{index}"
        text = _text(item, path, 40)
        if text in result:
            raise ProfileValidationError(path)
        result.append(text)
    return result


def validate_profile(raw_profile: object) -> dict:
    if not isinstance(raw_profile, dict) or raw_profile.keys() - REQUIRED - {"memo"}:
        raise ProfileValidationError("/profile")
    for key in sorted(REQUIRED):
        if key not in raw_profile:
            raise ProfileValidationError("/profile/" + key)
    profile = {
        "id": _text(raw_profile["id"], "/profile/id", 64),
        "name": _text(raw_profile["name"], "/profile/name", 30),
        "servings": validate_servings(raw_profile["servings"]),
        "spiceLevel": _text(raw_profile["spiceLevel"], "/profile/spiceLevel", 10),
    }
    if profile["spiceLevel"] not in SPICE_LEVELS:
        raise ProfileValidationError("/profile/spiceLevel")
    for key in ("allergies", "dislikes", "appliances"):
        profile[key] = _items(raw_profile[key], key)
    if "memo" in raw_profile:
        profile["memo"] = _text(raw_profile["memo"], "/profile/memo", 500)
    return profile
