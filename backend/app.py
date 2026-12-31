from uuid import uuid4

from flask import Flask, g, jsonify, request
from werkzeug.exceptions import RequestEntityTooLarge

if __package__:
    from .schemas.scan_schema import ProfileValidationError, ScanError, validate_scan
else:
    from schemas.scan_schema import ProfileValidationError, ScanError, validate_scan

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


def pending():
    return jsonify(error={
        "code": "NOT_IMPLEMENTED",
        "message": "아직 구현되지 않은 기능입니다.",
        "field": None,
        "requestId": g.request_id,
    }), 501


@app.post("/api/chef/chat")
def chat():
    return pending()


@app.post("/api/scan")
def scan():
    try:
        # Enforce the byte limit before checking content type or parsing JSON.
        body = request.get_data(cache=False)
        _, source = validate_scan(body, request.mimetype)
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
        # Only valid requests reach the future Gemini integration.
        return pending()
    finally:
        if not isinstance(source, list):
            source.close()
