"""Isolation, packaging, summary and authentication checks. All data is synthetic."""
import base64
import gzip
import json
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import fjord
import watch


def sample():
    return {
        "daily": [{"date": "2025-02-12", "steps": 0, "resting_hr": 58,
                   "private": "secret-marker", "stress_avg": None}],
        "sleep": [{"date": "2025-02-12", "total_min": 413, "start": "2025-02-11 23:55:00",
                   "end": "2025-02-12 06:48:00", "score": 77, "restlessness": "secret-marker"}],
        "activities": [
            {"id": "secret-marker", "type": "strength_training", "start_local": "2025-02-12 16:03:09",
             "duration_sec": 15000, "correction": {"duration_sec": 2200, "note": "secret-marker"},
             "garmin": {"samples": [1, 2, 3], "track": "secret-marker"}},
            {"id": "test", "type": "elliptical", "start_local": "2025-02-12", "duration_sec": 250,
             "manual_activity": {"distance_m": 985, "duration_sec": 400, "source": "secret-marker"}},
        ],
        "coverage": {"activities": ["2025-02-12"]},
        "sync": {"key": "secret-marker"},
    }


def embedded(html):
    return json.loads(re.search(r'<script id="settings" type="application/json">([^<]*)</script>', html)[1])


class FjordTest(unittest.TestCase):
    def test_limited_summary_preserves_unknowns_and_raw_duration(self):
        result = fjord.summary(sample())
        self.assertNotIn("secret-marker", str(result))
        self.assertEqual(result["daily"][0]["steps"], 0)
        self.assertNotIn("stress_avg", result["daily"][0])
        self.assertEqual(result["sleep"][0]["start"], "2025-02-11 23:55")
        self.assertEqual(result["activities"][0]["duration_sec"], 15000)
        self.assertEqual(result["activities"][0]["correction"]["duration_sec"], 2200)
        self.assertEqual(result["activities"][1]["manual_activity"]["distance_m"], 985)
        self.assertEqual(result["coverage"]["activities"], ["2025-02-12"])
        self.assertEqual(fjord.summary(result), result)

    def test_bad_fields_and_expanding_correction(self):
        records = sample()
        records["activities"][0]["correction"]["duration_sec"] = 15600
        records["daily"][0].update(steps=float("nan"), min_hr=-1, max_hr=True)
        records["sleep"].append({"date": "2025-02-30", "total_min": 360})
        result = fjord.summary(records)
        self.assertNotIn("correction", result["activities"][0])
        self.assertEqual(result["daily"], [{"date": "2025-02-12", "resting_hr": 58}])
        self.assertEqual(len(result["sleep"]), 1)

    def test_page_pending_equipment_does_not_add_activity(self):
        data = sample()
        docs = [{"kind": k, "month": "2025-02", "records": data[k]} for k in fjord.FIELDS]
        docs.extend([
            {"kind": "garmin_sync_state", "coverage": data["coverage"], "run_date": "2025-02-13",
             "pending": {"sleep": ["2025-02-13"]}},
            {"kind": "garmin_manual_activity_pending", "date": "2025-02-12", "records": [
                {"type": "running", "distance_m": 320, "reconciliation": "ambiguous_garmin_match"},
                {"type": "walking", "distance_m": 20, "reconciliation": "archived"}]}])
        summary = fjord.summary(fjord.page_records(docs))
        self.assertEqual(len(summary["activities"]), 2)
        self.assertEqual(len(summary["pending_equipment"]), 1)
        self.assertEqual(summary["sleep_pending"], "2025-02-13")
        self.assertEqual(summary["pending_equipment"][0]["distance_m"], 320)

    def test_no_remote_dependencies_in_offline_game(self):
        html = fjord.standalone()
        self.assertEqual(embedded(html)["mode"], "demo")
        self.assertEqual(embedded(html)["records"], [])
        self.assertNotIn("<script src=", html)
        self.assertNotIn('rel="stylesheet"', html)
        self.assertIn("three.js authors", html)
        self.assertLess(len(html.encode()), 1024 * 1024)

    def test_exhibition_cannot_contain_personal_profiles(self):
        html = fjord.standalone(exhibit=True)
        settings = embedded(html)
        self.assertEqual(settings["mode"], "demo")
        self.assertTrue(settings["exhibit"])
        self.assertEqual(settings["records"], [])
        self.assertEqual(settings["names"], list(fjord.DEFAULT_NAMES))
        self.assertNotIn("exhibit", embedded(fjord.standalone()))
        with self.assertRaises(ValueError):
            fjord.standalone([sample()], exhibit=True)
        with self.assertRaises(ValueError):
            fjord.standalone(names=["Person A", "B", "C"], exhibit=True)
        with self.assertRaises(ValueError):
            fjord.standalone(live=True, exhibit=True)

    def test_local_materials_and_webgl_fallbacks_are_bundled(self):
        html = fjord.standalone()
        self.assertIn("const AuroraSky", html)
        self.assertIn("function makeArrival", html)
        self.assertIn("function makeInstruments", html)
        self.assertIn("window.AuroraCabin", html)
        self.assertEqual(html.count('url("data:image/webp;base64,'), 2)
        self.assertNotIn('url("cabin.webp")', html)
        self.assertNotIn("localStorage.", html)

    def test_portfolio_export_uses_exactly_seven_known_public_files(self):
        with tempfile.TemporaryDirectory() as td:
            out = Path(td) / "site"
            args = [sys.executable, str(fjord.ROOT / "fjord.py"), str(out), "--format", "site"]
            for extra in (["--archive", "unknown.json"], ["--names", "A", "B", "C"]):
                result = subprocess.run(args + extra, capture_output=True)
                self.assertEqual(result.returncode, 2)
                self.assertFalse(out.exists())
            subprocess.run(args, check=True)
            expected = {"index.html", "play.html", "icon.png", "poster-h.webp", "poster-v.webp",
                        "loop-h.mp4", "loop-v.mp4"}
            self.assertEqual({m.name for m in out.iterdir()}, expected)
            settings = embedded((out / "play.html").read_text("utf-8"))
            self.assertTrue(settings["exhibit"])
            self.assertEqual(settings["records"], [])
            index = (out / "index.html").read_text("utf-8")
            for leaf in expected - {"index.html"}:
                self.assertIn(leaf, index)
            for key in ("h", "v"):
                data = (out / f"loop-{key}.mp4").read_bytes()
                self.assertEqual(data[4:8], b"ftyp")
                self.assertLess(data.index(b"moov"), data.index(b"mdat"))
            marker = out / "marker"
            marker.write_bytes(b"unchanged")
            self.assertEqual(subprocess.run(args, capture_output=True).returncode, 2)
            self.assertEqual(marker.read_bytes(), b"unchanged")

    def test_cli_can_only_export_anonymous_portfolio(self):
        with tempfile.TemporaryDirectory() as td:
            dest = Path(td) / "exhibit.html"
            args = [sys.executable, str(fjord.ROOT / "fjord.py"), str(dest), "--exhibit"]
            result = subprocess.run(args + ["--archive", str(Path(td) / "not-a-file")],
                                    capture_output=True, check=False)
            self.assertEqual(result.returncode, 2)
            self.assertFalse(dest.exists())
            subprocess.run(args, check=True)
            self.assertEqual(embedded(dest.read_text("utf-8"))["records"], [])

    def test_private_snapshot_and_script_escaping(self):
        data = sample()
        attack = "</script><img src=x onerror=alert(1)>"
        data["activities"][0]["type"] = attack
        html = fjord.standalone([data, {"sleep": []}], ["</script", "B", "C"])
        self.assertNotIn(attack, html)
        self.assertNotIn("secret-marker", html)
        info = embedded(html)
        self.assertEqual(info["mode"], "snapshot")
        self.assertEqual(info["records"][0]["activities"][0]["type"], attack)
        self.assertEqual(info["records"][1]["activities"], [])
        self.assertEqual(embedded(fjord.standalone())["records"], [])
        self.assertRaises(ValueError, fjord.standalone, [data, data], live=True)

    def test_page_bundle_size_and_no_private_endpoint(self):
        html = fjord.widget([sample()])
        self.assertLess(len(html.encode("utf-8")), 256*1024)
        self.assertNotIn("secret-marker", html)
        self.assertNotIn("/fjord.json", html)
        self.assertNotIn("__FJORD_", html)
        self.assertIn("data:image/webp;base64,", html)
        self.assertIn("sha384-", html)

    def test_cli_writes_new_files_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp) / "play.html"
            src = Path(tmp) / "source.json"
            src.write_text(json.dumps(sample()))
            args = [sys.executable, str(fjord.ROOT/"fjord.py"), str(dest), "--archive", str(src)]
            subprocess.run(args, check=True)
            self.assertEqual(embedded(dest.read_text())["mode"], "snapshot")
            self.assertNotEqual(subprocess.run(args, capture_output=True).returncode, 0)
            args[2] = str(fjord.ROOT/"fjord/not-for-sharing.html")
            self.assertNotEqual(subprocess.run(args, capture_output=True).returncode, 0)

    def test_routes_require_auth_and_do_not_contact_garmin(self):
        app = watch.application({"source": "garmin", "password": "sample"})
        def get(path, authorized, gz=False):
            env = {"PATH_INFO": path, "REQUEST_METHOD": "GET"}
            state = {}
            if authorized:
                env["HTTP_AUTHORIZATION"] = "Basic " + base64.b64encode(b"watch:sample").decode()
            if gz:
                env["HTTP_ACCEPT_ENCODING"] = "gzip"
            def respond(status, headers):
                state.update(code=status.split()[0], headers=dict(headers))
            return state, b"".join(app(env, respond))

        with patch.object(watch, "load", return_value=sample()), patch.object(watch, "sync") as sync:
            for path in ("/fjord", "/fjord.json"):
                state, body = get(path, False)
                self.assertEqual(state["code"], "401")
                self.assertFalse(body)
            state, body = get("/fjord.json", True)
            self.assertEqual(state["headers"]["Cache-Control"], "private, no-store")
            self.assertEqual(json.loads(body), fjord.summary(sample()))
            state, body = get("/fjord", True, True)
            self.assertEqual(state["headers"]["Content-Encoding"], "gzip")
            html = gzip.decompress(body).decode()
            self.assertEqual(embedded(html)["mode"], "server")
            self.assertNotIn("secret-marker", html)
            self.assertIn(b'href="/fjord"', get("/", True)[1])
            self.assertEqual(get("/fjord/unknown", True)[0]["code"], "404")
            self.assertIn('rel="manifest"', html)
            self.assertEqual(json.loads(get("/fjord.webmanifest", True)[1])["start_url"], "/fjord")
            self.assertTrue(get("/cabin-icon.png", True)[1].startswith(b"\x89PNG"))
            self.assertFalse(get("/fjord.webmanifest", False)[1])
            sync.assert_not_called()
