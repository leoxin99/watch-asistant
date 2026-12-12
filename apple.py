"""Health Auto Export daily metrics and v2 workouts, in a single-person archive."""
from datetime import datetime, timedelta
from pathlib import Path

from update_archive import CHINA_TIME, number


def local(value):
    stamp = datetime.fromisoformat(value.replace(" -", "-").replace(" +", "+"))
    if not stamp.tzinfo:
        raise ValueError("missing timezone")
    return stamp.astimezone(CHINA_TIME).replace(tzinfo=None).isoformat(" ", "seconds")


def quantity(value):
    return number((value or {}).get("qty"))


def import_apple(archive, payload):
    data = payload["data"]
    indexed = {}
    for kind in ("sleep", "daily", "activities"):
        key = "id" if kind == "activities" else "date"
        indexed[kind] = {r[key]: r.copy() for r in archive.get(kind, [])}
    accepted = 0
    seen = set()
    for metric in data.get("metrics", []):
        name = metric["name"]
        if name not in ("sleep_analysis", "step_count", "resting_heart_rate", "heart_rate"):
            continue
        for point in metric["data"]:
            day = local(point.get("sleepEnd") or point["date"])[:10]
            if (name, day) in seen:
                raise ValueError("select daily aggregation")
            seen.add((name, day))
            kind = "daily"
            if name == "sleep_analysis":
                if metric["units"] != "hr" or not number(point.get("totalSleep")):
                    raise ValueError("select summarized sleep in hours")
                kind = "sleep"
                fields = {"total_min": "totalSleep", "awake_min": "awake", "light_min": "core",
                          "deep_min": "deep", "rem_min": "rem"}
                values = {field: round(point[key] * 60, 2) for field, key in fields.items()
                          if number(point.get(key)) is not None}
                for field, key in (("start", "sleepStart"), ("end", "sleepEnd")):
                    if point.get(key):
                        values[field] = local(point[key])
            elif name == "heart_rate":
                values = {"min_hr": number(point.get("Min"), 1), "max_hr": number(point.get("Max"), 1)}
            elif name == "resting_heart_rate":
                values = {"resting_hr": number(point.get("qty", point.get("Avg")), 1)}
            else:
                values = {"steps": quantity(point)}
            present = {k: v for k, v in values.items() if v is not None}
            if present:
                indexed[kind].setdefault(day, {"date": day, "source": "Apple Health"}).update(present)
                accepted += 1
    for workout in data.get("workouts", []):
        if not workout.get("id") or not number(workout.get("duration")):
            raise ValueError("expected v2 workout")
        name = workout["name"]
        types = {"Running": "running", "Walking": "walking", "Cycling": "cycling",
                 "Traditional Strength Training": "strength_training",
                 "Functional Strength Training": "strength_training", "Elliptical": "elliptical"}
        key = "apple-" + str(workout["id"])
        row = {"id": key, "type": types.get(name, name), "source": "Apple Health",
               "start_local": local(workout["start"]), "duration_sec": workout["duration"],
               "avg_hr": quantity(workout.get("avgHeartRate")),
               "max_hr": quantity(workout.get("maxHeartRate")), "apple": workout}
        distance = workout.get("distance")
        if quantity(distance) is not None:
            scale = {"m": 1, "km": 1000, "mi": 1609.344}.get(distance.get("units"))
            if scale:
                row["distance_m"] = quantity(distance) * scale
        indexed["activities"].setdefault(key, {}).update({k: v for k, v in row.items() if v is not None})
        accepted += 1
    if not accepted:
        raise ValueError("no supported records")
    for kind, rows in indexed.items():
        order = "start_local" if kind == "activities" else "date"
        archive[kind] = sorted(rows.values(), key=lambda row: row[order])
    return accepted


def apple_export(path, archive):
    """Stream Apple Health's export.zip, selecting watch records to avoid phone overlap."""
    from xml.etree.ElementTree import iterparse
    from zipfile import ZipFile
    from collections import defaultdict
    from hashlib import sha256

    steps = defaultdict(float)
    resting = {}
    nights = defaultdict(list)
    workouts = {}
    stages = {"AsleepCore": "core", "AsleepREM": "rem", "AsleepDeep": "deep",
              "Asleep": "asleep", "AsleepUnspecified": "asleep", "Awake": "awake"}
    with ZipFile(path) as bundle:
        entry = next((n for n in bundle.namelist() if Path(n).name in ("export.xml", "导出.xml")), None)
        if not entry:
            raise ValueError("missing export.xml")
        with bundle.open(entry) as stream:
            events = iterparse(stream, events=("start", "end"))
            root = next(events)[1]
            depth = 0
            for event, node in events:
                if event == "start":
                    depth += 1
                    continue
                depth -= 1
                if depth:
                    continue
                row = node.attrib
                source = (row.get("device", "") + row.get("sourceName", "")).lower()
                if "watch" in source and node.tag in ("Record", "Workout"):
                    metric = row.get("type", "")
                    if metric.endswith("StepCount"):
                        steps[local(row["startDate"])[:10]] += float(row["value"])
                    elif metric.endswith("RestingHeartRate"):
                        resting[local(row["startDate"])[:10]] = float(row["value"])
                    elif metric.endswith("SleepAnalysis"):
                        stage = stages.get(row["value"].removeprefix("HKCategoryValueSleepAnalysis"))
                        if stage:
                            start, end = (datetime.fromisoformat(local(row[k])) for k in ("startDate", "endDate"))
                            # Evening segments belong to the night ending the next morning.
                            nights[(start.replace(hour=0, minute=0, second=0) +
                                    timedelta(days=int(start.hour >= 18))).date()].append((start, end, stage))
                    elif node.tag == "Workout":
                        name = row["workoutActivityType"].removeprefix("HKWorkoutActivityType")
                        key = sha256((name + row["startDate"]).encode()).hexdigest()
                        unit = {"min": 60, "s": 1, "hr": 3600}.get(row.get("durationUnit"))
                        if unit and float(row.get("duration", 0)) > 0:
                            workout = {"id": key, "name": name.replace("StrengthTraining", " Strength Training"),
                                       "start": row["startDate"], "end": row["endDate"],
                                       "duration": float(row["duration"]) * unit}
                            if row.get("totalDistance"):
                                workout["distance"] = {"qty": float(row["totalDistance"]),
                                                       "units": row.get("totalDistanceUnit")}
                            for stat in node.findall("WorkoutStatistics"):
                                attrs = stat.attrib
                                if attrs["type"].endswith("HeartRate"):
                                    for key_name, label in (("average", "avgHeartRate"), ("maximum", "maxHeartRate")):
                                        if key_name in attrs:
                                            workout[label] = {"qty": float(attrs[key_name])}
                                if "Distance" in attrs["type"] and "sum" in attrs:
                                    workout["distance"] = {"qty": float(attrs["sum"]), "units": attrs.get("unit")}
                            workouts[key] = workout
                node.clear()
                root.clear()
    metrics = []
    for name, values in (("step_count", steps), ("resting_heart_rate", resting)):
        metrics.append({"name": name, "data": [{"date": d + " 00:00:00 +0800", "qty": qty}
                                                 for d, qty in values.items()]})
    sleep = []
    for segments in nights.values():
        sums = defaultdict(float)
        cursor = None
        for start, end, stage in sorted(segments):
            start = max(cursor, start) if cursor else start
            if end > start:
                sums[stage] += (end - start).total_seconds() / 3600
                cursor = end
        total = sum(v for k, v in sums.items() if k != "awake")
        if total:
            sleep.append({**sums, "totalSleep": total, "sleepStart": str(min(segments)[0])+" +0800",
                          "sleepEnd": str(cursor)+" +0800"})
    metrics.append({"name": "sleep_analysis", "units": "hr", "data": sleep})
    return import_apple(archive, {"data": {"metrics": metrics, "workouts": list(workouts.values())}})
