"""Merge Garmin sync output into a private, local report archive."""

import argparse
import json
import math
import os
import tempfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path


KINDS = ("sleep", "daily", "activities")
CHINA_TIME = timezone(timedelta(hours=8))


def field(row, *keys):
    for key in keys:
        if not isinstance(row, dict):
            return None
        row = row.get(key)
    return row


def number(value, minimum=0):
    if type(value) in (int, float) and math.isfinite(value) and value >= minimum:
        return value
    return None


def minutes(value):
    seconds = number(value)
    return seconds / 60 if seconds is not None else None


def sleep_time(value):
    if isinstance(value, str) and value.isdecimal():
        value = int(value)
    timestamp = number(value, minimum=1)
    if timestamp is not None:
        stamp = datetime.fromtimestamp(timestamp / 1000, timezone.utc)
    elif isinstance(value, str):
        try:
            stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
    else:
        return None
    return stamp.astimezone(CHINA_TIME).replace(tzinfo=None).isoformat(sep=" ", timespec="seconds")


def activity_time(value):
    if not isinstance(value, str):
        return None
    try:
        stamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if stamp.tzinfo is not None:
        stamp = stamp.astimezone(CHINA_TIME).replace(tzinfo=None)
    return stamp.isoformat(sep=" ", timespec="seconds")


def sleep_row(day, row):
    return {
        "date": day,
        "start": sleep_time(row.get("sleepStartTimestampGMT")),
        "end": sleep_time(row.get("sleepEndTimestampGMT")),
        "total_min": minutes(row.get("sleepTimeSeconds")),
        "awake_min": minutes(row.get("awakeSleepSeconds")),
        "deep_min": minutes(row.get("deepSleepSeconds")),
        "light_min": minutes(row.get("lightSleepSeconds")),
        "rem_min": minutes(row.get("remSleepSeconds")),
        "score": number(field(row, "sleepScores", "overall", "value")),
        "avg_sleep_stress": number(row.get("avgSleepStress")),
    }


def daily_row(day, row):
    return {
        "date": day,
        "steps": number(field(row, "movement", "steps", "value")),
        "resting_hr": number(field(row, "heartRate", "restingValue"), minimum=1),
        "min_hr": number(field(row, "heartRate", "minValue"), minimum=1),
        "max_hr": number(field(row, "heartRate", "maxValue"), minimum=1),
        "stress_avg": number(field(row, "stress", "avgLevel")),
    }


def activity_row(day, row):
    activity_id = row.get("activityId")
    start = activity_time(row.get("startTimeLocal"))
    if activity_id is None or not start or start[:10] != day:
        return None
    return {
        "id": str(activity_id),
        "type": field(row, "activityType", "typeKey"),
        "start_local": start,
        "start_gmt": row.get("startTimeGMT"),
        "duration_sec": number(row.get("duration")),
        "elapsed_sec": number(row.get("elapsedDuration")),
        "distance_m": number(row.get("distance")),
        "avg_hr": number(row.get("averageHR"), minimum=1),
        "max_hr": number(row.get("maxHR"), minimum=1),
    }


def merged_archive(archive, records):
    for kind, normalize in zip(KINDS, (sleep_row, daily_row, activity_row)):
        key = "id" if kind == "activities" else "date"
        indexed = {str(row[key]): row for row in archive.get(kind, [])}
        for day, rows in records[kind].items():
            if date.fromisoformat(day).isoformat() != day or not isinstance(rows, list):
                raise ValueError("invalid date bucket")
            for row in rows:
                normalized = normalize(day, row)
                if normalized is None:
                    continue
                present = {k: v for k, v in normalized.items() if v is not None}
                if len(present) > 1:
                    target = indexed.setdefault(str(present[key]), {})
                    if isinstance(row.get("garmin"), dict):
                        detail = target.setdefault("garmin", {})
                        status = {**detail.get("source_status", {}),
                                  **row["garmin"].get("source_status", {})}
                        for source, payload in row["garmin"].items():
                            if source != "source_status" and payload is not None:
                                detail[source] = payload
                                status.pop(source, None)
                        detail["source_status"] = status
                    target.update(present)
        order = "start_local" if kind == "activities" else "date"
        archive[kind] = sorted(indexed.values(), key=lambda row: row[order])
    # Empty activity results require a daily measurement to establish device coverage.
    daily_minimums = {"steps": 0, "stress_avg": 0, "resting_hr": 1, "min_hr": 1, "max_hr": 1}
    observed = {row["date"] for row in archive["daily"]
                if any(number(row.get(key), minimum) is not None
                       for key, minimum in daily_minimums.items())}
    observed.update(row["start_local"][:10] for row in archive["activities"])
    coverage = archive.setdefault("coverage", {})
    queried = set(coverage.get("activities", [])) | records["activities"].keys()
    coverage["activities"] = sorted(queried & observed)
    return archive


def write_archive(path, archive):
    stream = tempfile.NamedTemporaryFile(
        mode="w", dir=path.parent, encoding="utf-8", delete=False
    )
    temp = Path(stream.name)
    try:
        with stream:
            json.dump(archive, stream, ensure_ascii=False, allow_nan=False)
            stream.write("\n")
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("incoming", type=Path, help="JSON output from garmin_sync.py")
    parser.add_argument("archive", type=Path, help="private JSON archive outside the repository")
    args = parser.parse_args()
    path = args.archive.resolve()
    if path.is_relative_to(Path(__file__).resolve().parent):
        parser.error("store the archive outside the source repository")
    if path == args.incoming.resolve():
        parser.error("use separate paths for the incoming JSON and the archive")

    try:
        incoming = json.loads(args.incoming.read_text(encoding="utf-8-sig"))
        records = incoming["records"]
        errors = incoming["errors"]
        if not isinstance(errors, list) or not all(isinstance(records.get(kind), dict) for kind in KINDS):
            raise ValueError("invalid sync output")
        archive = json.loads(path.read_text(encoding="utf-8-sig")) if path.exists() else {}
        merged = merged_archive(archive, records)
        write_archive(path, merged)
    except (OSError, UnicodeError, ValueError, TypeError, AttributeError, KeyError, OverflowError) as exc:
        parser.exit(2, f"archive update failed ({type(exc).__name__})\n")

    print("Archive totals: " + ", ".join(f"{kind}={len(merged[kind])}" for kind in KINDS))
    if errors:
        print(f"{len(errors)} date ranges failed during sync; fetch those ranges again.")
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
