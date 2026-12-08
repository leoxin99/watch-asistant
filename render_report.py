"""Render a local, offline report from a private normalized dashboard archive."""
import argparse
import json
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("archive", type=Path, help="private JSON with sleep, daily and activities")
parser.add_argument("output", type=Path, help="HTML file outside the repository")
parser.add_argument("--weekly", action="store_true", help="render the seven-day dashboard")
parser.add_argument("--as-of", type=date.fromisoformat,
                    help="Beijing reference date for --weekly (default: date when opened)")
args = parser.parse_args()
if args.as_of and not args.weekly:
    parser.error("--as-of requires --weekly")
root = Path(__file__).resolve().parent
if args.output.resolve().is_relative_to(root):
    parser.error("save personal reports outside the source repository")
with args.archive.open(encoding="utf-8-sig") as stream:
    records = json.load(stream)
if not all(isinstance(records.get(kind), list) for kind in ("sleep", "daily", "activities")):
    parser.error("expected normalized sleep, daily and activities arrays")
if not args.weekly and not any(records[kind] for kind in ("sleep", "daily", "activities")):
    parser.error("archive contains no records")
payload = json.dumps(records, ensure_ascii=False, allow_nan=False).replace("<", r"\u003c")
template = (root / ("weekly.html" if args.weekly else "report.html")).read_text(encoding="utf-8")
if args.weekly:
    template = template.replace("__AS_OF_DATE__", str(args.as_of or ""))
output = args.output.resolve()
with NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent, delete=False) as stream:
    temporary = Path(stream.name)
    try:
        stream.write(template.replace("__HEALTH_RECORDS__", payload))
        stream.close()
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
