"""Read selected Garmin China dates in one pass. Output JSON to a private consumer."""
import argparse
import io
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlencode
from zipfile import BadZipFile, ZipFile
from urllib.request import HTTPRedirectHandler, Request, build_opener

HOST = "https://personal.connectapi.garmin.cn"
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
DAY = timedelta(days=1)


class SameHostOnly(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def date_ranges(dates):
    start = last = None
    for day in sorted(set(dates)):
        if last and (day != last + DAY or day - start >= 15 * DAY):
            yield start, last
            start = None
        start = start or day
        last = day
    if start:
        yield start, last


def read_range(kind, start, end, get, full=False):
    period = {"startDate": start, "endDate": end}
    if kind == "sleep":
        data = get("/sleep-service/sleep/dailySleepSummariesByDate", period)
        rows = data if isinstance(data, list) else [data] if isinstance(data, dict) else []
        rows = [dict(r.get("dailySleepDTO", r), garmin={"summary": r}) if full
                else r.get("dailySleepDTO", r) for r in rows]
    elif kind == "daily":
        rows = get("/usersummary-service/v2/dailysummaries", period)["data"]
    else:
        rows = []
        seen = set()
        offset = 0
        while True:
            batch = get("/activitylist-service/activities/search/activities",
                        dict(period, start=offset, limit=50))
            if not isinstance(batch, list):
                raise ValueError("invalid activities")
            ids = {str(a["activityId"]) for a in batch if a.get("activityId") is not None}
            if len(ids) != len(batch) or seen.intersection(ids):
                raise ValueError("invalid activity page")
            seen.update(ids)
            rows.extend(batch)
            if len(batch) < 50:
                break
            offset += len(batch)
    if not isinstance(rows, list):
        raise ValueError("invalid records")
    result = defaultdict(list)
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("invalid record")
        if kind == "activities":
            fields = ("activityId", "activityType", "startTimeLocal", "startTimeGMT",
                      "duration", "elapsedDuration", "distance", "averageHR", "maxHR")
            day = (row.get("startTimeLocal") or "")[:10]
        elif kind == "daily":
            fields = ("calendarDate", "movement", "heartRate", "stress")
            day = row.get("calendarDate")
        else:
            fields = ("calendarDate", "sleepStartTimestampGMT", "sleepEndTimestampGMT",
                      "sleepTimeSeconds", "awakeSleepSeconds", "deepSleepSeconds",
                      "lightSleepSeconds", "remSleepSeconds", "sleepScores", "avgSleepStress")
            day = row.get("calendarDate")
            if not row.get("sleepTimeSeconds"):
                continue
        if not day or not start.isoformat() <= day <= end.isoformat():
            continue
        record = {key: row[key] for key in fields if key in row}
        if full and kind == "sleep":
            record["garmin"] = row["garmin"]
        if full and kind == "activities":
            record["garmin"] = {"list": row}
        result[day].append(record)
    return result


def fit_messages(payload):
    from garmin_fit_sdk import Decoder, Stream

    if payload.startswith(b"PK"):
        with ZipFile(io.BytesIO(payload)) as archive:
            item = next((item for item in archive.infolist()
                         if item.filename.lower().endswith(".fit") and not item.is_dir()), None)
            if item is None or item.file_size > 32 * 1024 * 1024:
                raise ValueError("FIT unavailable or exceeds size limit")
            payload = archive.read(item)
    decoder = Decoder(Stream.from_byte_array(bytearray(payload)))
    if not decoder.is_fit():
        raise ValueError("invalid FIT header")
    messages, errors = decoder.read()
    if errors:
        raise ValueError("FIT decode incomplete")
    return json.loads(json.dumps(messages, default=str))


def activity_details(day, row, get, fetch_fit):
    activity_id = str(row["activityId"])
    if not activity_id.isascii() or not activity_id.isdecimal():
        return [{"kind": "activity_details", "date": day, "error": "invalid activity ID"}]
    base = "/activity-service/activity/" + activity_id
    sources = {"summary": lambda: get(base, {}), "samples": lambda: get(base + "/details", {})}
    if fetch_fit is not None:
        sources["fit"] = lambda: fit_messages(fetch_fit(activity_id))
    errors = []
    for source, read in sources.items():
        try:
            row["garmin"][source] = read()
        except (OSError, ValueError, BadZipFile) as exc:
            code = getattr(exc, "code", type(exc).__name__)
            row["garmin"].setdefault("source_status", {})[source] = code
            if code not in (403, 404):
                errors.append({"kind": "activity_details", "date": day, "activity_id": activity_id,
                               "source": source, "error": code})
    return errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    kinds = ("sleep", "daily", "activities")
    for kind in kinds:
        parser.add_argument("--" + kind, nargs="+", type=date.fromisoformat, default=[])
    parser.add_argument("--key-file", type=Path, help="text file outside the source repository")
    parser.add_argument("--details", action="store_true",
                        help="include private raw sleep and activity details")
    parser.add_argument("--fit", action="store_true", help="also decode original FIT files")
    args = parser.parse_args()
    if args.fit:
        if not args.details:
            parser.error("--fit requires --details")
        try:
            import garmin_fit_sdk
        except ImportError:
            parser.error("install garmin-fit-sdk before using --fit")
    if not any(getattr(args, kind) for kind in kinds):
        parser.error("specify dates")
    if args.key_file:
        root = Path(__file__).resolve().parent
        if args.key_file.resolve().is_relative_to(root):
            parser.error("store the key file outside the source repository")
        try:
            key = args.key_file.read_text(encoding="utf-8-sig").strip()
        except (OSError, UnicodeError):
            parser.error("could not read the key file")
    else:
        key = os.getenv("GARMIN_PERSONAL_API_KEY", "").strip()
    if not key:
        sys.exit("provide a key using --key-file or GARMIN_PERSONAL_API_KEY")
    opener = build_opener(SameHostOnly())

    def fetch(path, auth, method="GET"):
        req = Request(HOST + path, headers={"Authorization": auth}, method=method)
        with opener.open(req, timeout=30) as response:
            return response.read()

    def get(path, params):
        return json.loads(fetch(path + "?" + urlencode(params), "Bearer " + token))

    try:
        token = fetch(TOKEN_PATH, "ApiKey " + key, "POST").decode().strip()
        if not token:
            raise ValueError("empty token")
    except (OSError, ValueError) as exc:
        sys.exit("Garmin authentication failed: " + str(getattr(exc, "code", type(exc).__name__)))

    result = {"records": {}, "errors": []}
    for kind in kinds:
        result["records"][kind] = {}
        for first, last in date_ranges(getattr(args, kind)):
            try:
                rows = read_range(kind, first, last, get, full=args.details)
                day = first
                while day <= last:
                    result["records"][kind][str(day)] = rows.get(str(day), [])
                    day += DAY
            except (OSError, ValueError, KeyError, AttributeError, TypeError) as exc:
                result["errors"].append({"kind": kind, "start": str(first), "end": str(last),
                                         "error": getattr(exc, "code", type(exc).__name__)})
    if args.details:
        def fetch_fit(activity_id):
            return fetch("/download-service/files/activity/" + activity_id, "Bearer " + token)

        with ThreadPoolExecutor(max_workers=3) as pool:
            jobs = [pool.submit(activity_details, day, row, get, fetch_fit if args.fit else None)
                    for day, rows in result["records"]["activities"].items() for row in rows]
            for job in jobs:
                result["errors"].extend(job.result())
    print(json.dumps(result, ensure_ascii=False))
    return int(bool(result["errors"]))


if __name__ == "__main__":
    sys.exit(main())
