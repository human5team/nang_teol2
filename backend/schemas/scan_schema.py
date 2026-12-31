"""Validate photo and ingredient-only requests without persisting image data."""

import base64
import json
from io import BytesIO
from struct import error as StructError

from PIL import Image

from .profile_schema import ProfileValidationError, validate_profile

FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP", "image/gif": "GIF"}
MAX_EDGE = 1280
PHOTO_KEYS = {"imageBase64", "mimeType"}
OVERRIDE_KEY = "ingredientsOverride"


class ScanError(ValueError):
    def __init__(self, code: str, message: str, field=None, status=400):
        self.code = code
        self.field = field
        self.status = status
        super().__init__(message)


def decode_photo(encoded: object, mime: object) -> Image.Image:
    if not isinstance(mime, str) or mime not in FORMATS:
        raise ScanError("UNSUPPORTED_IMAGE_TYPE", "JPEG, PNG, WebP, GIF 사진만 지원합니다.",
                        "/mimeType", 415)
    try:
        if not isinstance(encoded, str) or not encoded:
            raise ValueError()
        raw = base64.b64decode(encoded, validate=True)
        if base64.b64encode(raw).decode("ascii") != encoded:
            raise ValueError()
        # Pillow can decode PNG pixel data even when the final chunk is truncated.
        if mime == "image/png" and not raw.endswith(bytes.fromhex("0000000049454e44ae426082")):
            raise ValueError()
        # Restrict the decoder to the declared format, then check pixels before loading.
        with BytesIO(raw) as stream:
            with Image.open(stream, formats=[FORMATS[mime]]) as image:
                if image.format != FORMATS[mime] or max(image.size) > MAX_EDGE:
                    raise ValueError()
                image.verify()
        # verify() consumes the stream. Reopen to fully decode only the first frame.
        with BytesIO(raw) as stream:
            with Image.open(stream, formats=[FORMATS[mime]]) as image:
                image.load()
                return image.convert("RGBA")
    except (ValueError, OSError, SyntaxError, EOFError, StructError, OverflowError,
            Image.DecompressionBombError) as exc:
        raise ScanError("INVALID_IMAGE", "사진 데이터를 읽을 수 없습니다.",
                        "/imageBase64") from exc


def _ingredients(items: object) -> list[str]:
    message = "서로 다른 재료를 1~30개 입력해 주세요."
    if not isinstance(items, list) or not 1 <= len(items) <= 30:
        raise ScanError("INVALID_INGREDIENTS", message, "/ingredientsOverride")
    result = []
    for index, item in enumerate(items):
        if not isinstance(item, str) or not 1 <= len(item.strip()) <= 40 or item.strip() in result:
            raise ScanError("INVALID_INGREDIENTS", message, f"/ingredientsOverride/{index}")
        result.append(item.strip())
    return result


def validate_scan(body: bytes, mimetype: str) -> tuple[dict, Image.Image | list[str]]:
    if mimetype != "application/json":
        raise ScanError("UNSUPPORTED_MEDIA_TYPE", "JSON 형식으로 전송해 주세요.", status=415)
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError) as exc:
        raise ScanError("INVALID_JSON", "JSON 본문이 비었거나 형식이 잘못되었습니다.") from exc
    if not isinstance(data, dict) or data.keys() - PHOTO_KEYS - {"profile", OVERRIDE_KEY}:
        raise ScanError("INVALID_FIELD", "필드명과 자료형을 확인해 주세요.")
    profile = validate_profile(data.get("profile"))
    keys = data.keys() - {"profile"}
    if keys == PHOTO_KEYS:
        return profile, decode_photo(data["imageBase64"], data["mimeType"])
    if keys == {OVERRIDE_KEY}:
        return profile, _ingredients(data[OVERRIDE_KEY])
    raise ScanError("INVALID_SCAN_INPUT", "사진 또는 수정 재료 중 한 가지만 보내 주세요.")
