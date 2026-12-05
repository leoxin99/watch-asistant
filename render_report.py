"""Render a local, offline report from a private normalized dashboard archive."""
import argparse
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path, help="private JSON with sleep, daily and activities")
parser.add_argument("output", type=Path, help="HTML file outside the repository")
args = parser.parse_args()
root = Path(__file__).resolve().parent
if args.output.resolve().is_relative_to(root):
    parser.error("save personal reports outside the source repository")
with args.archive.open(encoding="utf-8") as stream:
    records = json.load(stream)
if not all(isinstance(records.get(kind), list) for kind in ("sleep", "daily", "activities")):
    parser.error("expected normalized sleep, daily and activities arrays")
if not any(records[kind] for kind in ("sleep", "daily", "activities")):
    parser.error("archive contains no records")
payload = json.dumps(records, ensure_ascii=False, allow_nan=False).replace("<", r"\u003c")
template = (root / "report.html").read_text(encoding="utf-8")
args.output.write_text(template.replace("__HEALTH_RECORDS__", payload), encoding="utf-8")
