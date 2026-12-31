from pathlib import Path
from uuid import uuid4

from dotenv import load_dotenv

from flask import Flask, g, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

if __package__:
    from .services.chat_service import generate_reply
    from .services.recipe_service import generate_recipes
    from .services.ingredient_service import RecognitionError, recognize_ingredients
    from .schemas.chat_schema import ChatError, validate_chat
    from .schemas.scan_schema import ProfileValidationError, ScanError, validate_scan
else:
    from services.chat_service import generate_reply
    from services.recipe_service import generate_recipes
    from services.ingredient_service import RecognitionError, recognize_ingredients
    from schemas.chat_schema import ChatError, validate_chat
    from schemas.scan_schema import ProfileValidationError, ScanError, validate_scan

load_dotenv(Path(__file__).with_name(".env"))
app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 15 * 1024 * 1024


@app.before_request
def assign_request_id():
    g.request_id = uuid4().hex


@app.after_request
def set_headers(response):
    response.headers["X-Request-ID"] = g.request_id
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/health")
def health():
    return jsonify(status="ok")


def error_response(status, code, message, field=None, retry_after=None):
    response = jsonify(error={
        "code": code, "message": message, "field": field, "requestId": g.request_id,
    })
    if retry_after:
        response.headers["Retry-After"] = str(retry_after)
    return response, status


@app.post("/api/chef/chat")
def chat():
    try:
        # Enforce the byte limit before checking content type or parsing JSON.
        body = request.get_data(cache=False)
        profile, messages, recipe = validate_chat(body, request.mimetype)
        return jsonify(reply=generate_reply(profile, messages, recipe))
    except RequestEntityTooLarge:
        return error_response(413, "BODY_TOO_LARGE", "요청 본문을 15 MiB 이하로 줄여 주세요.")
    except (ChatError, ProfileValidationError) as exc:
        return error_response(exc.status, exc.code, str(exc), exc.field)
    except RecognitionError as exc:
        return error_response(exc.status, exc.code, str(exc), retry_after=exc.retry_after)


@app.post("/api/scan", defaults={"ingredients_only": False})
@app.post("/api/scan/ingredients", defaults={"ingredients_only": True})
def scan(ingredients_only):
    try:
        # Enforce the byte limit before checking content type or parsing JSON.
        body = request.get_data(cache=False)
        profile, source = validate_scan(body, request.mimetype)
    except RequestEntityTooLarge:
        return jsonify(error={
            "code": "BODY_TOO_LARGE",
            "message": "요청 본문을 15 MiB 이하로 줄여 주세요.",
            "field": None,
            "requestId": g.request_id,
        }), 413
    except (ScanError, ProfileValidationError) as exc:
        return jsonify(error={
            "code": exc.code, "message": str(exc),
            "field": exc.field, "requestId": g.request_id,
        }), exc.status
    try:
        if not ingredients_only:
            return jsonify(generate_recipes(profile, source))
        if isinstance(source, list):
            return jsonify(error={
                "code": "INVALID_SCAN_INPUT", "message": "인식할 사진을 선택해 주세요.",
                "field": "/imageBase64", "requestId": g.request_id,
            }), 400
        return jsonify(recognizedIngredients=recognize_ingredients(source))
    except RecognitionError as exc:
        response = jsonify(error={
            "code": exc.code, "message": str(exc), "field": None, "requestId": g.request_id,
        })
        if exc.retry_after:
            response.headers["Retry-After"] = str(exc.retry_after)
        return response, exc.status
    finally:
        if not isinstance(source, list):
            source.close()
