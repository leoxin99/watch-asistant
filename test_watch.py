"""Offline checks using synthetic data only."""
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import watch
from apple import apple_export, import_apple


class WatchTest(unittest.TestCase):
    def test_restart_and_gaps(self):
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(watch, "HOME", Path(tmp)), patch.object(watch, "ARCHIVE", Path(tmp)/"archive.json"):
                with patch("watch.subprocess.run") as run:
                    run.return_value.stdout = b'{"records":{"sleep":{},"daily":{},"activities":{}},"errors":[]}'
                    watch.sync({"key": "synthetic"})
                    watch.sync({"key": "synthetic"})
                    self.assertEqual(run.call_count, 1)
                    self.assertEqual(len(watch.load()["sync"]["pending"]["sleep"]), 8)
        previous = {"date": "2025-01-01", "pending": {"sleep": ["2024-12-15"]}}
        planned = watch.plan(previous, date(2025, 1, 21))
        self.assertEqual(len(planned["activities"]), 20)
        self.assertIn("2024-12-15", planned["sleep"])

    def test_apple_replay(self):
        stamp = "2025-03-01 08:00:00 +0800"
        sleep = {"name": "sleep_analysis", "units": "hr",
                 "data": [{"sleepEnd": stamp, "totalSleep": 7.5}]}
        run = {"id": "demo", "name": "Running", "start": stamp, "duration": 1650,
               "distance": {"qty": 5, "units": "km"}}
        archive = {}
        for _ in range(2):
            import_apple(archive, {"data": {"metrics": [sleep], "workouts": [run]}})
        self.assertEqual(len(archive["activities"]), 1)
        self.assertEqual(archive["activities"][0]["distance_m"], 5000)
        self.assertEqual(archive["sleep"][0]["total_min"], 450)

    def test_native_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "export.zip"
            with ZipFile(path, "w") as bundle:
                bundle.writestr("apple_health_export/export.xml", """<HealthData>
                    <Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Apple Watch"
                    startDate="2025-02-28 23:30:00 +0800" endDate="2025-03-01 07:00:00 +0800"
                    value="HKCategoryValueSleepAnalysisAsleepCore"/>
                    </HealthData>""")
            archive = {}
            apple_export(path, archive)
            self.assertEqual(archive["sleep"][0]["date"], "2025-03-01")
            self.assertEqual(archive["sleep"][0]["total_min"], 450)
