"""No paid calls. Use a private temp database, synthetic pixels and deterministic clock."""

from concurrent.futures import ThreadPoolExecutor
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime
from io import BytesIO, StringIO
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory
import unittest

from cryptography.exceptions import InvalidTag
from fastapi.testclient import TestClient
from PIL import Image

from service import boohee
from service.app import build
from service.schema import Update
from service.vault import Vault, Refused, Limits, CST


def jpeg(metadata=False, width=100):
    output = BytesIO()
    picture = Image.new("RGB", (width, 80), "orange")
    exif = Image.Exif()
    if metadata:
        exif[270] = "test-location"
    picture.save(output, format="JPEG", exif=exif if metadata else b"", comment=b"private")
    return output.getvalue()


def sample():
    return dict(
        provider="apple",
        as_of="2026-04-12",
        sleep=[
            dict(date="2026-04-12", start="2026-04-11 23:30:00", end="2026-04-12 07:03:00", total_min=452)
        ],
        daily=[dict(date="2026-04-11", steps=0, resting_hr=62)],
        activities=[
            dict(
                id="hk-projection",
                type="walking",
                start_local="2026-04-11 09:20:00",
                duration_sec=3600,
                distance_m=5000,
            )
        ],
        coverage={"activities": [], "partial": ["2026-04-11"]},
    )


def meal():
    return dict(
        id="lunch",
        date="2026-04-11",
        slot=1,
        net=None,
        items=[dict(name="Synthetic lunch", amount=350, kcal=100, protein=7, carbs=11, fat=3, fiber=None)],
    )


class VaultTest(unittest.TestCase):
    def setUp(self):
        d = TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.now = datetime(2026, 4, 30, 23, 0, tzinfo=CST).timestamp()
        self.path = Path(d.name)
        self.db = Vault(self.path, create=True, clock=lambda: self.now, limits=Limits(2, 3, 3))
        self.owner = self.db.create_profile()
        self.pictures = []

        def fake(content):
            self.pictures.append(content)
            return meal()["items"]

        self.client = TestClient(build(self.db, fake), follow_redirects=False)
        self.addCleanup(self.client.close)
        self.phone = self.token("ios")
        self.wechat = self.token("wechat")

    def token(self, role, owner=None):
        code = self.db.issue(owner or self.owner, role)
        r = self.client.post("/v1/pair", json=dict(client=role, code=code))
        self.assertEqual(r.status_code, 200)
        return r.json()["token"]

    def auth(self, token=None):
        return {"Authorization": "Bearer " + (token or self.phone)}

    def read(self, token=None):
        return self.client.get("/v1/data", headers=self.auth(token))

    def put(self, body, token=None):
        return self.client.put("/v1/data", json=body, headers=self.auth(token))

    def doc(self):
        return dict(revision=0, notes={"meals": [meal()], "edits": []}, archive=sample())

    def photo(self, key=None, picture=None, auth=None, client=None):
        headers = {
            **self.auth(auth),
            "Idempotency-Key": key or secrets.token_hex(16),
            "content-type": "image/jpeg",
        }
        return (client or self.client).post(
            "/v1/recognitions", headers=headers, content=picture if picture is not None else jpeg()
        )

    def test_code_expires_and_is_role_bound(self):
        code = self.db.issue(self.owner, "ios")
        self.assertRaises(Refused, self.db.pair, code, "wechat")
        self.assertEqual(self.db.pair(code, "ios")["owner"], self.owner)
        self.assertRaises(Refused, self.db.pair, code, "ios")
        code = self.db.issue(self.owner, "wechat")
        self.now += 600
        self.assertRaises(Refused, self.db.pair, code, "wechat")
        self.assertEqual(self.read().status_code, 401)
        self.assertEqual(self.read(self.wechat).status_code, 200)
        self.now += 90 * 86400
        self.assertEqual(self.read(self.wechat).status_code, 401)

    def test_isolation_and_role_scope(self):
        other = self.token("ios", self.db.create_profile())
        self.assertEqual(self.put(self.doc(), self.wechat).status_code, 403)
        self.assertEqual(self.put(self.doc()).status_code, 200)
        self.assertEqual(self.read(self.wechat).json()["archive"], sample())
        self.assertIsNone(self.read(other).json()["archive"])
        self.assertEqual(self.read(other).json()["notes"]["meals"], [])
        self.assertEqual(self.client.delete("/v1/data", headers=self.auth(self.wechat)).status_code, 403)
        update = dict(revision=1, notes=dict(meals=[], edits=[]))
        self.assertEqual(self.put(update, self.wechat).json(), {"revision": 2})
        self.assertEqual(self.read().json()["archive"], sample())
        self.assertFalse(self.read().json()["notes"]["meals"])
        self.assertEqual(self.put(update).status_code, 409)

    def test_one_writer_and_redemption_under_race(self):
        code = self.db.issue(self.owner, "wechat")

        def run(fn):
            try:
                fn()
                return True
            except Refused:
                return False

        change = Update.model_validate(self.doc())
        with ThreadPoolExecutor(max_workers=5) as pool:
            self.assertEqual(sum(pool.map(run, [lambda: self.db.pair(code, "wechat")] * 5)), 1)
            self.assertEqual(sum(pool.map(run, [lambda: self.db.save(self.phone, change)] * 5)), 1)

    def test_encryption_aad_and_reopen(self):
        self.assertEqual(self.put(self.doc()).status_code, 200)
        binary = self.db.path.read_bytes()
        for marker in (b"Synthetic lunch", b"hk-projection", self.phone.encode(), self.wechat.encode()):
            self.assertNotIn(marker, binary)
        db = Vault(self.path, clock=lambda: self.now)
        self.assertEqual(db.read(self.phone)["archive"], sample())
        other = db.create_profile()
        with db.tx() as con:
            con.execute(
                "UPDATE profiles SET blob=(SELECT blob FROM profiles WHERE owner=?) WHERE owner=?",
                (other, self.owner),
            )
        self.assertRaises(InvalidTag, db.read, self.phone)
        self.assertEqual(self.read().json(), {"error": "internal"})

    def test_deletion_revokes_clients_and_codes(self):
        code = self.db.issue(self.owner, "ios")
        self.photo()
        self.assertEqual(self.client.delete("/v1/data", headers=self.auth()).status_code, 200)
        self.assertEqual(self.read().status_code, 401)
        self.assertEqual(self.read(self.wechat).status_code, 401)
        self.assertRaises(Refused, self.db.pair, code, "ios")
        with self.db.tx() as con:
            for table in ("sent", "credentials", "profiles"):
                self.assertEqual(con.execute("SELECT count(*) FROM " + table).fetchone()[0], 0)
            self.assertEqual(con.execute("SELECT count FROM totals").fetchone()[0], 1)

    def test_no_secret_or_health_in_errors(self):
        data = self.doc()
        data["archive"]["activities"][0]["gps"] = "private-sample"
        logs = StringIO()
        with redirect_stdout(logs), redirect_stderr(logs):
            response = self.put(data)
        self.assertNotIn("private-sample", logs.getvalue() + response.text)
        self.assertEqual(response.json(), {"error": "invalid"})
        self.assertEqual(self.client.get("/v1/data").status_code, 401)
        self.assertIn("no-store", self.read().headers["cache-control"])
        self.assertEqual(self.client.get("/v1/data/", headers=self.auth()).status_code, 404)
        self.assertEqual(self.client.get("/v1/data?foo=1", headers=self.auth()).status_code, 400)
        self.assertEqual(self.client.get("/docs").status_code, 404)

    def test_invalid_coverage_or_sample(self):
        for key, value in (
            ("as_of", "2026-13-01"),
            ("as_of", "2027-04-12"),
            ("coverage", dict(activities=["2026-04-11"])),
            ("daily", [dict(date="2026-04-11", steps=False)]),
            ("provider", "unknown"),
        ):
            data = self.doc()
            data["archive"][key] = value
            self.assertEqual(self.put(data).status_code, 400)
        for key, value in (("sample", True), ("slot", 9), ("net", 0), ("net", "120")):
            data = self.doc()
            data["notes"]["meals"][0][key] = value
            self.assertEqual(self.put(data).status_code, 400)
        data = self.doc()
        data["notes"]["meals"].append(meal())
        self.assertEqual(self.put(data).status_code, 400)
        self.assertEqual(self.read().json()["revision"], 0)

    def test_bound_image_validation_no_storage(self):
        self.assertEqual(self.photo(picture=b"").status_code, 400)
        self.assertEqual(self.photo(picture=jpeg(metadata=True)).status_code, 400)
        self.assertEqual(self.photo(picture=jpeg(width=2050)).status_code, 400)
        self.assertEqual(self.photo(picture=b"A" * 2097153).status_code, 413)
        self.assertEqual(self.photo(key="x").status_code, 400)
        self.assertEqual(self.photo(auth="bad").status_code, 401)
        self.assertFalse(self.pictures)
        self.assertEqual(self.photo().status_code, 200)
        self.assertNotIn(b"private", self.pictures[0])
        self.assertNotIn(b"Exif", self.pictures[0])
        self.assertFalse(self.read().json()["notes"]["meals"])
        self.assertEqual(set(p.name for p in self.path.iterdir()), {"master.key", "records.sqlite3"})

    def test_default_disabled(self):
        with TestClient(build(self.db)) as local:
            self.assertEqual(self.photo(client=local).json(), {"error": "disabled"})
            self.assertEqual(self.db.balance(self.phone)["day_left"], 2)

    def test_no_charge_replay_and_month_boundary(self):
        op = secrets.token_hex(16)
        self.assertEqual(self.photo(key=op).status_code, 200)
        self.assertEqual(self.photo(key=op, auth=self.wechat).json(), {"error": "duplicate"})
        self.assertEqual(self.photo().status_code, 200)
        self.assertEqual(self.photo().status_code, 429)
        self.assertTrue(len(self.pictures) == 2)
        again = Vault(self.path, clock=lambda: self.now, limits=Limits(2, 3, 3))
        self.assertRaises(Refused, again.reserve, self.phone, op)
        token = self.token("ios", self.db.create_profile())
        self.assertEqual(self.photo(auth=token).status_code, 200)
        self.assertEqual(self.photo(auth=token).json(), {"error": "limit"})
        self.now += 3601
        self.assertEqual(self.photo().json()["month_left"], 2)
        self.assertEqual(self.photo(key=op).status_code, 409)

    def test_timeout_counts_without_resend(self):
        def fail(content):
            self.pictures.append(content)
            raise boohee.FoodError("timeout")

        op = secrets.token_hex(16)
        with TestClient(build(self.db, fail)) as server:
            self.assertEqual(self.photo(key=op, client=server).json(), {"error": "timeout"})
            self.assertEqual(self.photo(key=op, client=server).status_code, 409)
        self.assertEqual(len(self.pictures), 1)
        self.assertEqual(self.db.balance(self.phone)["day_left"], 1)

    def test_admin_meter_is_global_persistent_and_local(self):
        self.assertEqual(self.db.usage(), {"month": "2026-04", "submissions": 0, "detail_requests": 0})
        self.assertEqual(self.photo().status_code, 200)
        self.db.before_lookup()
        self.db.before_lookup()
        second = self.token("ios", self.db.create_profile())
        self.assertEqual(self.photo(auth=second).status_code, 200)
        self.db.before_lookup()
        again = Vault(self.path, clock=lambda: self.now)
        self.assertEqual(again.usage(), {"month": "2026-04", "submissions": 2, "detail_requests": 3})
        self.assertEqual(self.client.get("/v1/usage", headers=self.auth()).status_code, 404)
        self.assertNotIn("submissions", self.read().json())
        self.assertNotIn("detail_requests", self.read().json())
        self.db.delete(self.phone)
        self.assertEqual(again.usage()["submissions"], 2)
        self.now += 3601
        self.assertEqual(again.usage(), {"month": "2026-05", "submissions": 0, "detail_requests": 0})

    def test_lookup_limit_counts_attempts_without_resubmitting_image(self):
        for limit in [1, 2, 3, 4, 5, 6]:
            calls, ticks = [], []

            def pending(path, key, body, timeout):
                calls.append(path)
                return {"code": 0, "data": {"task_id": "test", "status": 1}}

            with self.assertRaisesRegex(boohee.FoodError, "timeout"):
                boohee.recognize(
                    jpeg(),
                    "test",
                    pending,
                    lambda _: None,
                    checks=limit,
                    before_lookup=lambda: ticks.append(1),
                )
            self.assertEqual(len(ticks), limit)
            self.assertEqual(len(calls), 1 + limit)
            self.assertEqual(calls.count("image_recognize"), 1)
        self.assertRaises(boohee.FoodError, boohee.recognize, jpeg(), "test", pending, checks=0)

    def test_racing_operations_share_a_cap(self):
        def take(i):
            try:
                self.db.reserve(self.phone, "op" + str(i))
                return True
            except Refused:
                return False

        with ThreadPoolExecutor(max_workers=8) as pool:
            self.assertEqual(sum(pool.map(take, range(12))), 2)


class ProviderTest(unittest.TestCase):
    def test_one_picture_many_checks(self):
        calls = []

        def transport(path, key, body, timeout):
            calls.append(path)
            if len(calls) == 1:
                self.assertEqual(list(body), ["image_data"])
                data = dict(task_id="dummy")
            elif len(calls) == 2:
                self.assertIsNone(body)
                data = dict(status=1)
            else:
                data = dict(
                    status=2,
                    eating_items=[
                        dict(
                            name="Synthetic",
                            calories=99,
                            protein=12,
                            amount=175,
                            carbohydrate=5,
                            ingredients=[{"key": "fiber_dietary", "unit": "mg", "value": 420}],
                        )
                    ],
                )
            return dict(code=0, data=data)

        rows = boohee.recognize(jpeg(), "test", transport, lambda _: None)
        self.assertEqual(calls[0], "image_recognize")
        self.assertEqual(calls[1:], ["image_recognize_detail?task_id=dummy&ingredients=fiber_dietary"] * 2)
        self.assertIsNone(rows[0]["fat"])
        self.assertEqual(rows[0]["fiber"], 0.42)
        self.assertEqual(rows[0]["carbs"], 5)

    def test_timeout_status_and_missing_fields(self):
        for status, code, n in [(3, "no_food", 2), (4, "upstream", 2), (1, "timeout", 7)]:
            calls = []

            def transport(path, *args):
                calls.append(path)
                return dict(code=0, data={"task_id": "dummy"} if len(calls) == 1 else {"status": status})

            with self.assertRaisesRegex(boohee.FoodError, code):
                boohee.recognize(jpeg(), "test", transport, lambda _: None)
            self.assertEqual(len(calls), n)
            self.assertEqual(calls.count("image_recognize"), 1)
        self.assertIsNone(
            boohee.fiber({"ingredients": [{"key": "fiber_dietary", "value": 50, "unit": "%"}]})
        )
        self.assertIsNone(boohee.quantity(float("nan")))
        self.assertIsNone(boohee.quantity(True))

    def test_reject_redirect(self):
        with self.assertRaises(boohee.FoodError):
            boohee.RefuseRedirect().redirect_request(None, None, 302, "", {}, "https://example.invalid")


if __name__ == "__main__":
    unittest.main()
