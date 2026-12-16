"""Boohee image recognition only. The food diary and wearable data stay out of this module."""

import base64
import json
import math
import re
import time
from urllib.parse import urlencode
from urllib.request import Request, build_opener, HTTPRedirectHandler

BASE = "https://api.boohee.com/open-apis/v1/food/"
MAX_IMAGE = 2 * 1024 * 1024
MAX_RESULT = 512 * 1024


class FoodError(Exception):
    """Only a fixed error code can leave the bridge."""


class RefuseRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise FoodError("upstream")


def call(path, key, body, timeout):
    payload = json.dumps(body, separators=(",", ":")).encode() if body is not None else None
    req = Request(
        BASE + path,
        data=payload,
        headers={"Content-Type": "application/json", "X-Api-Key": key, "Accept": "application/json"},
    )
    with build_opener(RefuseRedirect()).open(req, timeout=timeout) as response:
        data = response.read(MAX_RESULT + 1)
        if response.status != 200 or len(data) > MAX_RESULT:
            raise FoodError("upstream")
        doc = json.loads(data)
    return doc


def check(doc):
    if not isinstance(doc, dict) or type(doc.get("code")) is not int or doc["code"] != 0:
        raise FoodError("upstream")
    data = doc.get("data")
    if not isinstance(data, dict):
        raise FoodError("upstream")
    return data


def quantity(value, ceiling=100, floor=0):
    if type(value) not in (int, float) or not floor <= value <= ceiling or not math.isfinite(value):
        return None
    return value


def fiber(item):
    ingredients = item.get("ingredients")
    if not isinstance(ingredients, list):
        return None
    for x in ingredients:
        if not isinstance(x, dict) or x.get("key") != "fiber_dietary":
            continue
        unit = str(x.get("unit") or x.get("unit_name") or "").lower().strip()
        v = quantity(x.get("value"), 100000)
        if v is None:
            return None
        if unit in ("mg", "毫克"):
            return v / 1000
        if unit in ("g", "克"):
            return quantity(v)
    return None


def normalize(data):
    items = data.get("eating_items")
    if not isinstance(items, list) or not 1 <= len(items) <= 40:
        raise FoodError("no_food")
    rows = []
    for it in items:
        if not isinstance(it, dict) or not isinstance(it.get("name"), str):
            raise FoodError("invalid")
        name = it["name"].strip()
        if not 1 <= len(name) <= 60 or any(ord(c) < 32 for c in name):
            raise FoodError("invalid")
        rows.append(
            dict(
                name=name,
                amount=quantity(it.get("amount"), 10000, 0.01),
                kcal=quantity(it.get("calories"), 1000),
                protein=quantity(it.get("protein")),
                carbs=quantity(it.get("carbohydrate")),
                fat=quantity(it.get("fat")),
                fiber=fiber(it),
            )
        )
    return rows


def recognize(
    jpeg, key, transport=call, pause=time.sleep, clock=time.monotonic, *, checks=6, before_lookup=None
):
    # When result requests are billed separately, allow fewer, more widely spaced checks.
    schedules = {
        1: (7,),
        2: (4, 8),
        3: (2, 5, 7),
        4: (1, 3, 5, 6),
        5: (1, 2, 3, 4, 5),
        6: (0, 1, 2, 3, 4, 5),
    }
    if type(checks) is not int or checks not in schedules:
        raise FoodError("invalid")
    if not key:
        raise FoodError("disabled")
    if (
        not 4 <= len(jpeg) <= MAX_IMAGE
        or not jpeg.startswith(b"\xff\xd8\xff")
        or not jpeg.endswith(b"\xff\xd9")
    ):
        raise FoodError("invalid")
    # Only accept a fresh canvas JPEG. Reject typical metadata-bearing files, not just their MIME.
    if any(tag in jpeg for tag in (b"Exif\x00\x00", b"http://ns.adobe.com/xap/", b"Photoshop 3.0\x00")):
        raise FoodError("invalid")
    deadline = clock() + 27
    try:
        saved = check(
            transport("image_recognize", key, {"image_data": base64.b64encode(jpeg).decode("ascii")}, 10)
        )
        task = saved.get("task_id")
        if not isinstance(task, str) or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,200}", task):
            raise FoodError("upstream")
        path = "image_recognize_detail?" + urlencode({"task_id": task, "ingredients": "fiber_dietary"})
        for delay in schedules[checks]:
            if deadline - clock() <= delay + 0.2:
                break
            if delay:
                pause(delay)
            remaining = deadline - clock()
            if remaining < 0.2:
                break
            if before_lookup is not None:
                before_lookup()
            data = check(transport(path, key, None, min(6, remaining)))
            status = data.get("status")
            if type(status) is not int:
                raise FoodError("upstream")
            if status == 2:
                return normalize(data)
            if status == 3:
                raise FoodError("no_food")
            if status != 1:
                raise FoodError("upstream")
        raise FoodError("timeout")
    except FoodError:
        raise
    except (ValueError, OSError, TypeError, OverflowError):
        raise FoodError("upstream") from None
