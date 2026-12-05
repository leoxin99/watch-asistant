"""Read selected Garmin China dates in one pass. Output JSON to a private consumer."""
import argparse
import json
import os
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import urlencode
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


def read_range(kind, start, end, get):
    period = {"startDate": start, "endDate": end}
    if kind == "sleep":
        data = get("/sleep-service/sleep/dailySleepSummariesByDate", period)
        rows = data if isinstance(data, list) else [data] if isinstance(data, dict) else []
        rows = [r.get("dailySleepDTO", r) for r in rows]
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
        result[day].append({key: row[key] for key in fields if key in row})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    kinds = ("sleep", "daily", "activities")
    for kind in kinds:
        parser.add_argument("--" + kind, nargs="+", type=date.fromisoformat, default=[])
    parser.add_argument("--key-file", type=Path, help="text file outside the source repository")
    args = parser.parse_args()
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
                rows = read_range(kind, first, last, get)
                day = first
                while day <= last:
                    result["records"][kind][str(day)] = rows.get(str(day), [])
                    day += DAY
            except (OSError, ValueError, KeyError, AttributeError, TypeError) as exc:
                result["errors"].append({"kind": kind, "start": str(first), "end": str(last),
                                         "error": getattr(exc, "code", type(exc).__name__)})
    print(json.dumps(result, ensure_ascii=False))
    return int(bool(result["errors"]))


if __name__ == "__main__":
    sys.exit(main())
