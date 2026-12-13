"""Assemble the offline game or serve a small, explicitly selected watch summary."""
import argparse
import base64
import json
import math
import os
import re
from datetime import date
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ASSETS = ROOT / "fjord"
DEFAULT_NAMES = ("小北", "阿澄", "橘子")
FIELDS = {
    "daily": ("steps", "resting_hr", "min_hr", "max_hr", "stress_avg"),
    "sleep": ("total_min", "deep_min", "rem_min", "awake_min", "score"),
    "activities": ("duration_sec", "distance_m", "avg_hr", "max_hr", "calories_kcal"),
}


def timestamp(value):
    if not isinstance(value, str):
        return None
    if not re.fullmatch(r"\d{4}-\d\d-\d\d(?:[ T](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?)?", value):
        return None
    try:
        date.fromisoformat(value[:10])
    except ValueError:
        return None
    return value[:16].replace("T", " ")


def numeric(row, keys):
    return {key: row[key] for key in keys if type(row.get(key)) in (int, float)
            and 0 <= row[key] < 1e10 and math.isfinite(row[key])}


def page_records(documents):
    """Convert the selected owner's monthly archive blocks to the game schema."""
    data = {kind: [] for kind in FIELDS}
    data["pending_equipment"] = []
    for obj in documents:
        kind = obj.get("kind")
        if kind in FIELDS and obj.get("month"):
            data[kind].extend(obj.get("records", []))
        elif kind == "garmin_sync_state":
            data["coverage"] = obj.get("coverage", {})
            run = obj.get("run_date")
            if run and run in obj.get("pending", {}).get("sleep", []):
                data["sleep_pending"] = run
        elif kind == "garmin_manual_activity_pending":
            for r in obj.get("records", []):
                if r.get("reconciliation") == "ambiguous_garmin_match":
                    data["pending_equipment"].append({**r, "date": obj.get("date")})
    return data


def summary(data, limit=120):
    """Keep calendar summaries, not FIT, GPS, notes, device IDs or unknown fields."""
    output = {key: [] for key in FIELDS}
    dates = set()
    for kind, keys in FIELDS.items():
        time_key = "start_local" if kind == "activities" else "date"
        for row in data.get(kind, []):
            if not isinstance(row, dict):
                continue
            when = timestamp(row.get(time_key))
            if not when:
                continue
            record = numeric(row, keys)
            if kind != "activities" and not record:
                continue
            record[time_key] = when if kind == "activities" else when[:10]
            if kind == "sleep":
                for k in ("start", "end"):
                    stamp = timestamp(row.get(k))
                    if stamp:
                        record[k] = stamp
            if kind == "activities":
                if isinstance(row.get("type"), str):
                    record["type"] = row["type"][:56]
                c = row.get("correction")
                if isinstance(c, dict):
                    duration = numeric(c, ("duration_sec",)).get("duration_sec", 0)
                    if 0 < duration <= record.get("duration_sec", 0):
                        record["correction"] = {"duration_sec": duration}
                manual = row.get("manual_activity")
                if isinstance(manual, dict):
                    vals = numeric(manual, ("duration_sec", "distance_m", "calories_kcal"))
                    if vals:
                        record["manual_activity"] = vals
            dates.add(when[:10])
            output[kind].append(record)
    keep = set(sorted(dates)[-limit:])
    for kind in FIELDS:
        output[kind] = [r for r in output[kind] if (r.get("date") or r["start_local"])[:10] in keep]
    covered = data.get("coverage", {}).get("activities", [])
    output["coverage"] = {"activities": sorted(day for day in keep if day in covered)}
    output["pending_equipment"] = []
    for row in data.get("pending_equipment", []):
        if not isinstance(row, dict) or row.get("date") not in keep:
            continue
        item = numeric(row, ("duration_sec", "distance_m"))
        item["date"] = row["date"]
        item["type"] = str(row.get("type", ""))[:56]
        output["pending_equipment"].append(item)
    wait_day = timestamp(data.get("sleep_pending"))
    if wait_day and not any(r["date"] == wait_day for r in output["sleep"]):
        output["sleep_pending"] = wait_day
    return output


def inline_json(obj):
    return (json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
            .replace("<", r"\u003c").replace(">", r"\u003e").replace("&", r"\u0026"))


@lru_cache(maxsize=1)
def template():
    html = (ASSETS / "index.html").read_text(encoding="utf-8")
    css = (ASSETS / "style.css").read_text(encoding="utf-8")
    for view in ("cabin", "harbor"):
        preview = base64.b64encode((ASSETS / (view + ".webp")).read_bytes()).decode("ascii")
        css = css.replace(f'url("{view}.webp")', f'url("data:image/webp;base64,{preview}")')
    html = html.replace('<link rel="stylesheet" href="style.css">', "<style>" + css + "</style>")
    for script in ("vendor/three.min.js", "solar.js", "coast.js", "flight.js", "health.js", "objects.js", "terminal.js", "world.js"):
        js = (ASSETS / script).read_text(encoding="utf-8")
        if script.startswith("vendor/"):
            license_text = (ASSETS / "vendor/THREE-LICENSE.txt").read_text(encoding="utf-8")
            js = "/*\n" + license_text + "\n*/\n" + js
        html = html.replace(f'<script src="{script}"></script>', "<script>" + js + "</script>")
    return html


def standalone(records=(), names=DEFAULT_NAMES, live=False, *, exhibit=False):
    if exhibit and (records or live or tuple(names) != DEFAULT_NAMES):
        raise ValueError("Exhibition builds only accept anonymous demo profiles.")
    if live and len(records) != 1:
        raise ValueError("A private server belongs to one person.")
    if len(records) > 2:
        raise ValueError("Only two local slots are available.")
    payload = {"mode": "server" if live else "snapshot" if records else "demo",
               "names": [str(n)[:8] for n in names], "records": [summary(d) for d in records]}
    if exhibit:
        payload["exhibit"] = True
    html = template().replace('{"mode":"demo"}', inline_json(payload), 1)
    if live:
        return html.replace("<!-- private-manifest -->", '<link rel="manifest" crossorigin="use-credentials" href="/fjord.webmanifest">')
    image = base64.b64encode((ASSETS / "cabin-icon.png").read_bytes()).decode("ascii")
    return html.replace('href="cabin-icon.png"', f'href="data:image/png;base64,{image}"')


def widget(records, names=DEFAULT_NAMES):
    """Small Page companion with the same scene, no server refresh or upload code."""
    text = (ASSETS / "companion.html").read_text(encoding="utf-8")
    world = "\n".join((ASSETS / script).read_text(encoding="utf-8")
                      for script in ("solar.js", "coast.js", "flight.js", "world.js"))
    text = text.replace("__FJORD_WORLD__", world)
    for key in ("cabin", "harbor"):
        preview = base64.b64encode((ASSETS / (key + ".webp")).read_bytes()).decode("ascii")
        text = text.replace("__" + key.upper() + "_PREVIEW__", preview)
    for limit in (90, 60, 30, 14, 7):
        payload = {"names": [str(n)[:8] for n in names], "records": [summary(d, limit) for d in records]}
        result = text.replace("__FJORD_RECORDS__", inline_json(payload), 1)
        if len(result.encode()) < 256 * 1024:
            return result
    raise ValueError("Too many records for a compact Page embed.")


def build_portfolio(dest):
    """Create a clean static directory with only the exhibition build and its own artwork."""
    public = ROOT / "showcase"
    files = {
        "index.html": (public / "portfolio.html").read_bytes(),
        "play.html": standalone(exhibit=True).encode("utf-8"),
        "icon.png": (ASSETS / "cabin-icon.png").read_bytes(),
    }
    for asset in ("loop-h.mp4", "loop-v.mp4", "poster-h.webp", "poster-v.webp"):
        files[asset] = (public / asset).read_bytes()
    # Refuse mixed deployments. Public assets should never be added to a private app folder.
    dest.mkdir(exist_ok=False)
    for name, body in files.items():
        with (dest / name).open("xb") as handle:
            handle.write(body)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--archive", type=Path, action="append", default=[],
                        help="Use once per person. The output becomes private.")
    parser.add_argument("--names", nargs=3, default=DEFAULT_NAMES, metavar=("FIRST", "SECOND", "CAT"))
    parser.add_argument("--exhibit", action="store_true",
                        help="Portfolio build. Demo only. Disable personal imports and custom URLs.")
    parser.add_argument("--format", choices=("game", "summary", "page", "site"), default="game",
                        help="Use site to build a new, public-safe portfolio directory.")
    args = parser.parse_args()
    dest = args.output.resolve()
    if args.exhibit and (args.format != "game" or args.archive or tuple(args.names) != DEFAULT_NAMES):
        parser.error("--exhibit accepts the demo game only. Omit --archive, --names and --format.")
    if args.format == "site":
        if args.archive or tuple(args.names) != DEFAULT_NAMES:
            parser.error("A public site can only contain demo profiles.")
        if dest.exists() or not dest.parent.is_dir():
            parser.error("Choose a new subdirectory inside an existing folder.")
        build_portfolio(dest)
        return
    if (args.archive or tuple(args.names) != DEFAULT_NAMES) and dest.is_relative_to(ROOT):
        parser.error("Save personal files outside the source repository.")
    if len(args.archive) > 2 or (args.format == "summary" and len(args.archive) != 1):
        parser.error("Use one archive for summary or up to two for the game.")
    if dest in {x.resolve() for x in args.archive}:
        parser.error("Choose a separate output file.")
    data = [json.loads(x.read_text(encoding="utf-8")) for x in args.archive]
    if any(not isinstance(d, dict) or not any(d.get(k) for k in FIELDS) for d in data):
        parser.error("Expected Watch Assistant archive data.")
    if args.format == "summary":
        html = inline_json(summary(data[0]))
    elif args.format == "page":
        html = widget(data, args.names)
    else:
        html = standalone(data, args.names, exhibit=args.exhibit)
    if dest.exists():
        parser.error("Choose a new output path to avoid overwriting a file.")
    with os.fdopen(os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
        f.write(html.encode())


if __name__ == "__main__":
    main()
