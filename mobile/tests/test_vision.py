"""End-to-end recognition bridge tests with real local JPEGs and no live traffic."""
from io import BytesIO
import json
from pathlib import Path
import tempfile
import unittest

from fastapi.testclient import TestClient
from PIL import Image

from service import vision
from service.app import build
from service.boohee import FoodError
from service.vault import Vault


def pixels():
    file = BytesIO()
    Image.new("RGB", (64, 80), "green").save(file, format="JPEG", comment=b"hidden_comment")
    return file.getvalue()


def reply(items):
    return {"choices": [{"message": {"content": json.dumps({"items": items})}, "finish_reason": "stop"}]}


class VisionTests(unittest.TestCase):
    def test_references_and_mixed_food(self):
        egg, rice, dish = vision.normalize(reply([
            {"name": "水煮全蛋", "amount": 50, "kcal": 999},
            {"name": "熟短粒白米饭", "amount": 150, "fiber": 8},
            {"name": "青椒炒蛋", "amount": 100, "kcal": 140, "carbs": 5, "fat": 9, "protein": 9},
        ]))
        self.assertEqual(egg["kcal"], 155)
        self.assertEqual(rice["kcal"], 130)
        self.assertIsNone(rice["fiber"])
        self.assertEqual(dish["kcal"], 140)
        self.assertIsNone(dish["fiber"])

    def test_bad_or_empty_result_never_becomes_zero(self):
        with self.assertRaisesRegex(FoodError, "no_food"):
            vision.normalize(reply([]))
        for case in [
            None, {}, {"name": "水煮全蛋", "amount": True},
            {"name": "米饭<script>", "amount": 30, "kcal": 10},
            {"name": "青菜", "kcal": 99, "amount": 190, "fiber": 8, "carbs": 0},
            {"name": "蔬菜", "kcal": 610, "amount": 200, "carbs": 2, "fat": 5, "protein": 4},
            {"name": "蔬菜", "kcal": 400, "amount": 0},
            {"name": "蔬菜", "kcal": 400, "amount": 120, "protein": -1},
        ]:
            with self.assertRaises(FoodError):
                vision.normalize(reply([case]))
        truncated = reply([{"name": "水煮全蛋", "amount": 50}])
        truncated["choices"][0]["finish_reason"] = "length"
        with self.assertRaises(FoodError):
            vision.normalize(truncated)

    def test_vision_protocol(self):
        calls = []

        class Opener:
            def open(self, request, timeout):
                calls.append(request)
                f = BytesIO(json.dumps(reply([{"name": "水煮全蛋", "amount": 50}])).encode())
                f.status = 200
                return f

        for vendor in ["deepseek", "qwen", "glm"]:
            items = vision.recognize(pixels(), "mock-key", vendor, Opener())
            self.assertEqual(items[0]["kcal"], 155)
            r = calls[-1]
            self.assertEqual(r.full_url, vision.PROVIDERS[vendor]["url"])
            self.assertTrue(r.full_url.startswith("https://"))
            self.assertEqual(r.get_header("Authorization"), "Bearer mock-key")
            body = json.loads(r.data)
            self.assertEqual(len(body["messages"]), 1)
            self.assertEqual(len(body["messages"][0]["content"]), 2)
            self.assertNotIn("mock-key", str(body))
            self.assertIn("JSON", str(body))
            image = body["messages"][0]["content"][0]["image_url"]["url"]
            self.assertTrue(image.startswith("/9j/" if vendor == "glm" else "data:image/jpeg;base64,/9j/"))
        self.assertEqual(len(calls), 3)
        with self.assertRaisesRegex(FoodError, "disabled"):
            vision.recognize(pixels(), "mock-key", "https://other.invalid/", Opener())
        self.assertEqual(len(calls), 3)

    def test_vendor_error_never_echoes_sensitive_text_or_retries(self):
        attempts = []
        class Broken:
            def open(self, req, timeout):
                attempts.append(True)
                raise ValueError("credential")
        with self.assertRaisesRegex(FoodError, "^upstream$"):
            vision.recognize(pixels(), "mock", "qwen", Broken())
        self.assertEqual(len(attempts), 1)

    def test_provider_pin_before_reservation_and_deduplication(self):
        with tempfile.TemporaryDirectory() as d:
            vault = Vault(Path(d), create=True)
            owner = vault.create_profile()
            calls = []

            def fixture(jpeg):
                calls.append(jpeg)
                return vision.normalize(reply([{"name": "鲜橙", "amount": 100}]))

            with TestClient(build(vault, fixture, provider="deepseek")) as client:
                r = client.post("/v1/pair", json={"code": vault.issue(owner, "ios"), "client": "ios"}).json()
                self.assertEqual(r["photo_provider"], "deepseek")
                auth = {"Authorization": "Bearer " + r["token"]}
                for url in ["/v1/data", "/v1/status"]:
                    self.assertEqual(client.get(url, headers=auth).json()["photo_provider"], "deepseek")
                h = {**auth, "Content-Type": "image/jpeg", "Idempotency-Key": "synthetic-op-12345"}
                url = "/v1/recognitions"
                before = vault.balance(r["token"])
                for wrong in [{}, {"X-Wrist-Provider": "qwen"}, {"X-Wrist-Provider": "boohee"}]:
                    response = client.post(url, headers={**h, **wrong}, content=pixels())
                    self.assertEqual(response.status_code, 409)
                    self.assertEqual(response.json(), {"error": "provider"})
                self.assertEqual(vault.balance(r["token"]), before)
                self.assertFalse(calls)
                h["X-Wrist-Provider"] = "deepseek"
                result = client.post(url, headers=h, content=pixels())
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json()["photo_provider"], "deepseek")
                self.assertEqual(result.json()["items"][0]["kcal"], 47)
                self.assertEqual(client.post(url, headers=h, content=pixels()).json()["error"], "duplicate")
                self.assertEqual(len(calls), 1)
                self.assertNotIn(b"hidden_comment", calls[0])
