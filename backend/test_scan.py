import base64
import json
import unittest
from io import BytesIO
from unittest.mock import patch

from PIL import Image

from app import app
from schemas.scan_schema import validate_scan

PROFILE = dict(id="solo", name="자취", servings=1, allergies=None,
               dislikes=[], appliances=[], spiceLevel="순한맛")


def photo(fmt="PNG", size=(20, 10), **options):
    with BytesIO() as buf, Image.new("RGB", size, "red") as image:
        image.save(buf, format=fmt, **options)
        return dict(profile=PROFILE, imageBase64=base64.b64encode(buf.getvalue()).decode(),
                    mimeType="image/" + fmt.lower())


class ScanTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def check(self, status, code, **kwargs):
        with patch("app.generate_recipes", return_value={}) as next_step:
            response = self.client.post("/api/scan", **kwargs)
            self.assertEqual(next_step.call_count, int(status == 200))
        self.assertEqual(response.status_code, status)
        if status == 200:
            self.assertEqual(response.status_code, 200)
            return
        error = response.json["error"]
        self.assertEqual(error["code"], code)
        self.assertEqual(error["requestId"], response.headers["X-Request-ID"])
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        return error

    def test_valid_photos(self):
        for fmt in ("JPEG", "PNG", "WEBP", "GIF"):
            with self.subTest(fmt=fmt):
                self.check(200, None, json=photo(fmt, (1280, 10)))

    def test_first_frame(self):
        with Image.new("RGB", (20, 10), "blue") as second:
            data = photo("GIF", save_all=True, append_images=[second])
        _, image = validate_scan(json.dumps(data).encode(), "application/json")
        with image:
            self.assertEqual(image.getpixel((0, 0)), (255, 0, 0, 255))

    def test_bad_image(self):
        valid = photo()
        encoded = valid["imageBase64"]
        truncated = base64.b64encode(base64.b64decode(encoded)[:-1]).decode()
        self.check(400, "INVALID_IMAGE", json=dict(valid, imageBase64=truncated))
        for invalid in (None, 1, "", "%%%", "YWJj", " " + encoded,
                        "data:image/png;base64," + encoded, encoded[:48]):
            error = self.check(400, "INVALID_IMAGE", json=dict(valid, imageBase64=invalid))
            self.assertEqual(error["field"], "/imageBase64")
        self.check(400, "INVALID_IMAGE", json=dict(photo("JPEG"), mimeType="image/png"))
        self.check(400, "INVALID_IMAGE", json=photo(size=(1, 1281)))
        self.check(415, "UNSUPPORTED_IMAGE_TYPE", json=dict(valid, mimeType="image/svg+xml"))

    def test_body_limit(self):
        limit = app.config["MAX_CONTENT_LENGTH"]
        body = json.dumps(photo()).encode().ljust(limit)
        self.check(200, None, data=body, content_type="application/json")
        self.check(413, "BODY_TOO_LARGE", data=body + b" ", content_type="text/plain")

    def test_request_order(self):
        self.check(415, "UNSUPPORTED_MEDIA_TYPE", data="bad", content_type="text/plain")
        for body in (b"", b"{", bytes([255])):
            self.check(400, "INVALID_JSON", data=body, content_type="application/json")
        self.check(400, "INVALID_FIELD", json={"unexpected": 1})
        self.check(400, "INVALID_PROFILE", json={})
        for partial in ({}, {"imageBase64": "abc"}, {"mimeType": "image/png"},
                        dict(photo(), ingredientsOverride=["두부"])):
            self.check(400, "INVALID_SCAN_INPUT", json={"profile": PROFILE, **partial})

    def test_override(self):
        for items in ([], None, [" "], [False], ["가"*41], ["오이", " 오이 "], list(range(31))):
            self.check(400, "INVALID_INGREDIENTS", json=dict(profile=PROFILE, ingredientsOverride=items))
        data = dict(profile=PROFILE, ingredientsOverride=[str(i) for i in range(30)])
        self.check(200, None, json=data)
        data["ingredientsOverride"] = [" 대파 ", "두부"]
        _, items = validate_scan(json.dumps(data).encode(), "application/json")
        self.assertEqual(items, ["대파", "두부"])
