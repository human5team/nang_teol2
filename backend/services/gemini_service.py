import os

import httpx2 as httpx
from google import genai
from google.genai import errors, types
from google.genai._interactions_errors import APIError, APITimeoutError


class RecognitionError(Exception):
    def __init__(self, status, code, message, retry_after=None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.retry_after = retry_after


def _generate(timeout: float, **request) -> str:
    if timeout <= 0:
        raise RecognitionError(504, "AI_TIMEOUT", "AI 응답 시간이 초과되었습니다.")
    key = os.getenv("GEMINI_API_KEY", "").strip()
    if not key:
        raise RecognitionError(500, "AI_NOT_CONFIGURED", "서버의 AI 설정이 필요합니다.")

    options = types.HttpOptions(timeout=max(1, int(timeout * 1000)), retry_options=types.HttpRetryOptions(attempts=1))
    try:
        with genai.Client(api_key=key, http_options=options) as client:
            interaction = client.interactions.create(
                model=os.getenv("GEMINI_MODEL") or "gemini-3.1-flash-lite",
                store=False,
                timeout=timeout,
                **request,
            )
    except (APIError, errors.APIError, httpx.HTTPError, TimeoutError, ValueError) as exc:
        # Interactions and generateContent use different SDK exception hierarchies.
        status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
        if status in (401, 403):
            raise RecognitionError(403, "AI_PERMISSION_DENIED", "AI 접근 권한을 확인해 주세요.") from exc
        if status == 429:
            headers = getattr(getattr(exc, "response", None), "headers", {})
            delay = headers.get("retry-after", "")
            seconds = int(delay) if delay.isascii() and delay.isdigit() and len(delay) < 9 else 0
            raise RecognitionError(429, "RATE_LIMITED", "요청이 많습니다. 잠시 후 다시 시도해 주세요.",
                                   seconds or 60) from exc
        if status == 504 or isinstance(exc, (TimeoutError, httpx.TimeoutException, APITimeoutError)):
            raise RecognitionError(504, "AI_TIMEOUT", "AI 응답 시간이 초과되었습니다.") from exc
        raise RecognitionError(502, "AI_UPSTREAM_ERROR", "AI 서비스 연결에 실패했습니다.") from exc
    text = interaction.output_text
    if not isinstance(text, str) or not text.strip():
        raise RecognitionError(502, "AI_INVALID_OUTPUT", "AI 응답이 비어 있습니다. 다시 시도해 주세요.")
    return text


def _generation_schema(value):
    """Keep array cardinality validation server-side to limit Gemini schema complexity."""
    if isinstance(value, dict):
        return {key: _generation_schema(item) for key, item in value.items()
                if key not in ("minItems", "maxItems")}
    if isinstance(value, list):
        return [_generation_schema(item) for item in value]
    return value


def generate_json(inputs: list, schema: dict, timeout: float = 45) -> str:
    return _generate(
        timeout, input=inputs,
        response_format={"type": "text", "mime_type": "application/json", "schema": _generation_schema(schema)},
    )


def generate_text(instruction: str, steps: list, timeout: float = 45) -> str:
    """Return a plain-text reply to a conversation of user_input and model_output steps."""
    return _generate(timeout, input=steps, system_instruction=instruction)
