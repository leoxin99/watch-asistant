"""Opt-in API. No debug endpoints, form uploads, redirects, client cookies or access logs."""

import io
import re
import threading
from collections import deque
from time import monotonic
from typing import Callable

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from starlette.requests import ClientDisconnect
from PIL import Image, ImageOps
from pydantic import ValidationError

from . import boohee, vision
from .schema import Pair, Update
from .vault import Vault, Refused, MAX_BODY


def bearer(req: Request) -> str:
    header = req.headers.get("authorization", "")
    if not re.fullmatch(r"Bearer [A-Za-z0-9_-]{43}", header):
        raise Refused("session", 401)
    return header[7:]


async def receive(req: Request, media: str, cap: int) -> bytes:
    if (
        req.headers.get("content-type", "").lower().split(";", 1)[0].strip() != media
        or req.headers.get("content-encoding", "identity") != "identity"
    ):
        raise Refused("format", 415)
    length = req.headers.get("content-length")
    if length and (not re.fullmatch(r"\d{1,10}", length) or int(length) > cap):
        raise Refused("large", 413)
    data = bytearray()
    async for chunk in req.stream():
        if len(data) + len(chunk) > cap:
            raise Refused("large", 413)
        data.extend(chunk)
    return bytes(data)


def jpeg_clean(data: bytes) -> bytes:
    if (
        not data.startswith(b"\xff\xd8\xff")
        or not data.endswith(b"\xff\xd9")
        or any(tag in data for tag in (b"Exif\x00\x00", b"http://ns.adobe.com/xap/", b"Photoshop 3.0\x00"))
    ):
        raise Refused("invalid")
    try:
        with Image.open(io.BytesIO(data), formats=["JPEG"]) as src:
            if min(src.size) < 32 or max(src.size) > 2048:
                raise Refused("invalid")
            src.load()
            # A new pixel buffer ensures no inherited EXIF, thumbnails, comments or ICC data.
            rgb = Image.new("RGB", src.size)
            rgb.paste(ImageOps.exif_transpose(src).convert("RGB"))
            rgb.thumbnail((1440, 1440))
            out = io.BytesIO()
            rgb.save(out, format="JPEG", quality=90)
            jpeg = out.getvalue()
            if len(jpeg) > boohee.MAX_IMAGE:
                raise Refused("large", 413)
            return jpeg
    except (Image.DecompressionBombError, Image.DecompressionBombWarning, ValueError, OSError, SyntaxError):
        raise Refused("invalid") from None


def build(vault: Vault, recognize: Callable | None = None, *, provider: str = 'boohee') -> FastAPI:
    if provider != 'boohee' and provider not in vision.PROVIDERS:
        raise ValueError('Unknown photo service')
    features = {'photos': recognize is not None, 'photo_provider': provider if recognize else None}
    api = FastAPI(openapi_url=None, docs_url=None, redoc_url=None, redirect_slashes=False)
    recent = deque()
    capacity = threading.BoundedSemaphore(3)

    @api.middleware("http")
    async def quiet(req: Request, call_next):
        try:
            if req.url.query or req.headers.get("origin"):
                raise Refused("format", 400)
            response = await call_next(req)
        except Refused as exc:
            response = JSONResponse({"error": exc.code}, status_code=exc.status)
        except (ValidationError, ValueError, ClientDisconnect, RecursionError):
            response = JSONResponse({"error": "invalid"}, status_code=400)
        except Exception:
            # No stack trace or validation details containing health and food data.
            response = JSONResponse({"error": "internal"}, status_code=500)
        response.headers["cache-control"] = "private, no-store, max-age=0"
        response.headers["x-content-type-options"] = "nosniff"
        response.headers["referrer-policy"] = "no-referrer"
        return response

    @api.post("/v1/pair")
    async def pair(req: Request):
        t = monotonic()
        while recent and recent[0] < t - 60:
            recent.popleft()
        if len(recent) >= 30:
            raise Refused("busy", 429)
        recent.append(t)
        form = Pair.model_validate_json(await receive(req, "application/json", 512))
        return {**vault.pair(form.code, form.client), **features}

    @api.get("/v1/status")
    def status(req: Request):
        return {**features, **vault.balance(bearer(req))}

    @api.get("/v1/data")
    def read(req: Request):
        return {**vault.read(bearer(req)), **status(req)}

    @api.put("/v1/data")
    async def save(req: Request):
        token = bearer(req)
        vault.check(token)
        data = await receive(req, "application/json", MAX_BODY)

        def write():
            return vault.save(token, Update.model_validate_json(data))

        return await run_in_threadpool(write)

    @api.delete("/v1/data")
    def delete(req: Request):
        vault.delete(bearer(req))
        return {"ok": True}

    @api.post("/v1/logout")
    def logout(req: Request):
        vault.logout(bearer(req))
        return {"ok": True}

    @api.post("/v1/recognitions")
    async def recognize_meal(req: Request):
        token = bearer(req)
        vault.check(token)
        if recognize is None:
            raise Refused("disabled", 503)
        # Older clients explicitly disclosed only Boohee. Never route them to a different vendor.
        if req.headers.get("x-wrist-provider", "boohee") != provider:
            raise Refused("provider", 409)
        op = req.headers.get("idempotency-key", "")
        if not re.fullmatch(r"[a-zA-Z0-9_-]{16,128}", op):
            raise Refused("operation")
        if not capacity.acquire(blocking=False):
            raise Refused("busy", 429)
        try:
            raw = await receive(req, "image/jpeg", boohee.MAX_IMAGE)
            jpeg = await run_in_threadpool(jpeg_clean, raw)
            balance = vault.reserve(token, op)
            try:
                items = await run_in_threadpool(recognize, jpeg)
            except boohee.FoodError as exc:
                reason = str(exc)
                safe = reason if reason in ("timeout", "no_food", "disabled", "invalid") else "upstream"
                raise Refused(safe, 502) from None
            return {"items": items, "photo_provider": provider, **balance}
        finally:
            capacity.release()

    return api
