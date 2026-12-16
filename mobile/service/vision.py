"""One confirmed, bounded image request. No client-supplied URLs and no provider fallback."""
import base64
import json
import re
from pathlib import Path
from urllib.request import Request, build_opener

from .boohee import FoodError, RefuseRedirect, MAX_IMAGE, MAX_RESULT, quantity

ASSETS = Path(__file__).resolve().parents[1] / "cloudfunctions" / "wristMeal"
SPEC = json.loads((ASSETS / "vision.json").read_text(encoding="utf-8"))
FOODS = json.loads((ASSETS / "foods.json").read_text(encoding="utf-8"))
PROVIDERS = SPEC["providers"]


def body(provider, jpeg):
    if provider not in PROVIDERS:
        raise FoodError("disabled")
    cfg = PROVIDERS[provider]
    url = ("data:image/jpeg;base64," if cfg["base64"] == "data" else "") + base64.b64encode(jpeg).decode("ascii")
    return {
        "model": cfg["model"], **cfg["options"], "stream": False, "max_tokens": SPEC["max_tokens"],
        "messages": [{"role": "user", "content": [
            {"type": "image_url", "image_url": {"url": url}},
            {"type": "text", "text": SPEC["prompt"] + "、".join(FOODS)},
        ]}],
    }


def value(v, ceiling, floor=0):
    if quantity(v, ceiling, floor) is None:
        raise FoodError("invalid")
    return v


def row(item):
    if not isinstance(item, dict) or not isinstance(item.get("name"), str):
        raise FoodError("invalid")
    name = item["name"].strip()
    if not re.fullmatch(r"[\u3400-\u9fffa-zA-Z0-9（）()·、 +\-]{1,40}", name) or not re.search(r"[\u3400-\u9fff]", name):
        raise FoodError("invalid")
    amount = value(item.get("amount"), 5000, 1)
    if name in FOODS:
        return dict(name=name, amount=amount, **FOODS[name]["values"])
    kcal = value(item.get("kcal"), 930)
    protein, carbs, fat, fiber = (
        None if item.get(key) is None else value(item[key], 100) for key in ("protein","carbs","fat","fiber")
    )
    if fiber is not None and carbs is not None and fiber > carbs + 0.5:
        raise FoodError("invalid")
    if (protein or 0) + (carbs or 0) + (fat or 0) > 103:
        raise FoodError("invalid")
    if None not in (protein, carbs, fat):
        estimate = 4*protein + 4*carbs + 9*fat - 2*(fiber or 0)
        if abs(kcal - estimate) > max(35, 0.35 * estimate):
            raise FoodError("invalid")
    return dict(name=name, amount=amount, kcal=kcal, protein=protein, carbs=carbs, fat=fat, fiber=fiber)


def normalize(doc):
    try:
        choice = doc["choices"][0]
        if choice.get("finish_reason") not in (None, "stop") or not isinstance(choice["message"]["content"], str):
            raise FoodError("upstream")
        result = json.loads(choice["message"]["content"])
        items = result["items"]
        if not isinstance(items, list) or len(items) > 12:
            raise FoodError("invalid")
        if not items:
            raise FoodError("no_food")
        rows = [row(item) for item in items]
        if sum(i["amount"] for i in rows) > 5000:
            raise FoodError("invalid")
        return rows
    except (AttributeError, IndexError, KeyError, RecursionError, ValueError, TypeError, OverflowError):
        raise FoodError("invalid") from None


def recognize(jpeg, key, provider, opener=None):
    if not key or provider not in PROVIDERS:
        raise FoodError("disabled")
    if not 4 <= len(jpeg) <= MAX_IMAGE or not jpeg.startswith(b"\xff\xd8\xff") or not jpeg.endswith(b"\xff\xd9"):
        raise FoodError("invalid")
    if any(tag in jpeg for tag in (b"Exif\x00\x00", b"http://ns.adobe.com/xap/", b"Photoshop 3.0\x00")):
        raise FoodError("invalid")
    # The caller (app.jpeg_clean) has decoded and re-encoded only the pixels.
    req = Request(PROVIDERS[provider]["url"],
                  data=json.dumps(body(provider, jpeg), ensure_ascii=False).encode("utf-8"),
                  headers={"Content-Type": "application/json", "Authorization": "Bearer " + key})
    try:
        with (opener or build_opener(RefuseRedirect())).open(req, timeout=23) as response:
            data = response.read(MAX_RESULT + 1)
            if response.status != 200 or len(data) > MAX_RESULT:
                raise FoodError("upstream")
            return normalize(json.loads(data))
    except TimeoutError:
        raise FoodError("timeout") from None
    except FoodError:
        raise
    except Exception:
        raise FoodError("upstream") from None
