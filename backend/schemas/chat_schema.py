"""Validate chat requests before any text is passed to the model."""

import json

from pydantic import Field, ValidationError

from .profile_schema import validate_profile

# The backend runs both as a script (app.py) and as a package (backend.app).
if __package__ == "schemas":
    from services.recipe_service import Recipe
else:
    from ..services.recipe_service import Recipe

MAX_MESSAGES = 40
MODEL_MESSAGES = 14
MAX_TEXT = 8000
ROLES = ("user", "assistant")


class ChatError(ValueError):
    def __init__(self, code: str, message: str, field=None, status=400):
        self.code = code
        self.field = field
        self.status = status
        super().__init__(message)


class RecipeContext(Recipe):
    """A recipe returned by /api/scan, including the id added by the server."""

    id: str = Field(min_length=1, max_length=80)


def _messages(items: object) -> list[dict]:
    def error(field):
        return ChatError("INVALID_MESSAGES", "질문과 대화 내역을 확인해 주세요.", field)

    if not isinstance(items, list) or not 1 <= len(items) <= MAX_MESSAGES:
        raise error("/messages")
    result = []
    for index, item in enumerate(items):
        path = f"/messages/{index}"
        if not isinstance(item, dict) or item.keys() != {"role", "text"}:
            raise error(path)
        role, text = item["role"], item["text"]
        if role not in ROLES:
            raise error(path + "/role")
        if not isinstance(text, str) or not 1 <= len(text.strip()) <= MAX_TEXT:
            raise error(path + "/text")
        result.append({"role": role, "text": text.strip()})
    if result[-1]["role"] != "user":
        raise error(f"/messages/{len(result) - 1}/role")
    # Check every message first, then keep only the recent ones for the model.
    return result[-MODEL_MESSAGES:]


def _recipe_context(raw: object) -> dict:
    try:
        return RecipeContext.model_validate(raw).model_dump()
    except ValidationError as exc:
        first = exc.errors()[0]
        # Report the parent object instead of echoing an unknown key.
        loc = first["loc"][:-1] if first["type"] == "extra_forbidden" else first["loc"]
        field = "/".join(["/recipeContext", *map(str, loc)])
        raise ChatError("INVALID_CONTEXT", "선택한 레시피 형식을 확인해 주세요.", field) from exc


def validate_chat(body: bytes, mimetype: str) -> tuple[dict, list[dict], dict | None]:
    """Return the profile, recent messages, and the selected recipe if one was sent."""
    if mimetype != "application/json":
        raise ChatError("UNSUPPORTED_MEDIA_TYPE", "JSON 형식으로 전송해 주세요.", status=415)
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError) as exc:
        raise ChatError("INVALID_JSON", "JSON 본문이 비었거나 형식이 잘못되었습니다.") from exc
    if not isinstance(data, dict) or data.keys() - {"profile", "messages", "recipeContext"}:
        raise ChatError("INVALID_FIELD", "필드명과 자료형을 확인해 주세요.")
    profile = validate_profile(data.get("profile"))
    messages = _messages(data.get("messages"))
    # An explicit null is invalid. Omit the key when no recipe is selected.
    context = _recipe_context(data["recipeContext"]) if "recipeContext" in data else None
    return profile, messages, context
