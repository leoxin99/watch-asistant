"""One household member and one data source per private installation."""
import argparse
import base64
import getpass
import gzip
import hmac
import json
import os
import secrets
import subprocess
import sys
import threading
from datetime import datetime, timedelta
from contextlib import contextmanager
from pathlib import Path

from apple import apple_export, import_apple
from fjord import standalone, summary
from update_archive import CHINA_TIME, KINDS, daily_row, sleep_row, merged_archive, write_archive

ROOT = Path(__file__).resolve().parent
HOME = Path(os.getenv("WATCH_DIR", str(Path.home() / ".watch-assistant"))).resolve()
if HOME.is_relative_to(ROOT):
    raise SystemExit("Choose WATCH_DIR outside the source repository.")
ARCHIVE = HOME / "archive.json"
CONFIG = HOME / "config.json"
LOCK = threading.Lock()


@contextmanager
def writer():
    # A CLI import or manual sync may run alongside the HTTP process.
    with LOCK, (HOME / "writer.lock").open("a+b") as stream:
        if os.name == "nt":
            import msvcrt
            stream.seek(0)
            msvcrt.locking(stream.fileno(), msvcrt.LK_LOCK, 1)
        else:
            import fcntl
            fcntl.flock(stream, fcntl.LOCK_EX)
        yield


def now():
    return datetime.now(CHINA_TIME)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def load():
    return read(ARCHIVE) if ARCHIVE.exists() else {kind: [] for kind in KINDS}


def setup(source):
    if CONFIG.exists() or ARCHIVE.exists():
        raise SystemExit("Existing installation. Use its config or another WATCH_DIR.")
    config = {"source": source, "password": secrets.token_urlsafe(18)}
    if source == "garmin":
        key = os.environ.get("GARMIN_PERSONAL_API_KEY") or getpass.getpass("Garmin China API key: ")
        if not key.strip():
            raise SystemExit("Empty key")
        config["key"] = key.strip()
    else:
        config["upload_token"] = secrets.token_urlsafe(32)
    write_archive(CONFIG, config)
    print("Private configuration:", CONFIG)
    print("View credentials locally in config.json. Keep them out of Git.")


def plan(state, today):
    last = state.get("date")
    if last and last >= str(today):
        return None
    first = min(today - timedelta(days=7), datetime.fromisoformat(last).date() if last else today)
    days = {str(first + timedelta(days=i)) for i in range((today - first).days)}
    pending = {k: sorted(days.union(state.get("pending", {}).get(k, []))) for k in KINDS}
    pending["sleep"].append(str(today))
    return pending


def sync(config):
    with writer():
        archive = load()
        today = now().date()
        pending = plan(archive.get("sync", {}), today)
        if not pending:
            return
        state = {"date": str(today), "pending": pending, "status": "started"}
        archive["sync"] = state
        write_archive(ARCHIVE, archive)
        args = [sys.executable, str(ROOT / "garmin_sync.py"), "--details", "--fit"]
        for kind, days in pending.items():
            args.extend(["--" + kind, *days])
        try:
            result = subprocess.run(args, capture_output=True, timeout=1800,
                                    env={**os.environ, "GARMIN_PERSONAL_API_KEY": config["key"]})
            incoming = json.loads(result.stdout)
            records = incoming["records"]
            merged_archive(archive, records)
            failed = {error.get("date") for error in incoming["errors"]}
            for kind in KINDS:
                dates = set(records[kind])
                if kind == "activities":
                    dates.intersection_update(archive["coverage"]["activities"])
                    dates.difference_update(failed)
                else:
                    normalize = sleep_row if kind == "sleep" else daily_row
                    dates = {d for d in dates if any(
                        any(isinstance(v, (float, int)) for v in normalize(d, row).values())
                        for row in records[kind][d])}
                pending[kind] = sorted(set(pending[kind]) - dates)
            state["status"] = "partial" if any(pending.values()) or incoming["errors"] else "complete"
            if any(any(rows.values()) for rows in records.values()):
                archive["updated_at"] = now().isoformat(timespec="minutes")
        except (OSError, subprocess.TimeoutExpired, ValueError, KeyError, TypeError):
            archive = load()
            archive["sync"]["status"] = "failed"
        write_archive(ARCHIVE, archive)


def schedule(config):
    while True:
        current = now()
        try:
            if current.hour >= 12:
                sync(config)
        except Exception:
            print("Scheduled sync unavailable. Check private storage.", file=sys.stderr)
        tomorrow = current.date() + timedelta(days=int(current.hour >= 12))
        noon = datetime.combine(tomorrow, datetime.min.time(), tzinfo=CHINA_TIME).replace(hour=12)
        threading.Event().wait(max(1, (noon - now()).total_seconds()))


def application(config):
    basic = base64.b64encode(("watch:" + config["password"]).encode()).decode()
    def app(env, respond):
        def reply(code, body=b"", mime="text/plain", extra=()):
            headers = [("Content-Type", mime), ("Cache-Control", "private, no-store"),
                       ("Referrer-Policy", "no-referrer"), ("X-Content-Type-Options", "nosniff"),
                       ("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; "
                        "style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; "
                        "manifest-src 'self'; frame-ancestors 'none'")]
            respond(code, headers + list(extra))
            return [body]
        path = env["PATH_INFO"]
        auth = env.get("HTTP_AUTHORIZATION", "").encode()
        if path == "/apple" and config["source"] == "apple" and env["REQUEST_METHOD"] == "POST":
            if not hmac.compare_digest(auth, ("Bearer " + config["upload_token"]).encode()):
                return reply("403 Forbidden")
            try:
                size = int(env.get("CONTENT_LENGTH") or 0)
                if not 0 < size <= 16 * 1024 * 1024:
                    return reply("413 Payload Too Large")
                payload = json.loads(env["wsgi.input"].read(size))
                with writer():
                    archive = load()
                    count = import_apple(archive, payload)
                    archive["updated_at"] = now().isoformat(timespec="minutes")
                    write_archive(ARCHIVE, archive)
                return reply("200 OK", json.dumps({"accepted": count}).encode(), "application/json")
            except (ValueError, TypeError, KeyError, AttributeError, OverflowError):
                return reply("422 Unprocessable Entity", b"Expected Health Auto Export daily JSON or workouts v2")
        if not hmac.compare_digest(auth, ("Basic " + basic).encode()):
            return reply("401 Unauthorized", extra=[("WWW-Authenticate", 'Basic realm="Watch"')])
        if env["REQUEST_METHOD"] != "GET":
            return reply("405 Method Not Allowed")
        if path == "/version":
            return reply("200 OK", str(ARCHIVE.stat().st_mtime_ns if ARCHIVE.exists() else 0).encode())
        if path == "/cabin-icon.png":
            return reply("200 OK", (ROOT / "fjord" / "cabin-icon.png").read_bytes(), "image/png")
        if path == "/fjord.webmanifest":
            manifest = {"name": "极光小屋 · Tromsø", "short_name": "极光小屋", "start_url": "/fjord",
                        "display": "standalone", "theme_color": "#0a1b35", "background_color": "#0a1b35",
                        "icons": [{"src": "/cabin-icon.png", "type": "image/png", "sizes": "512x512"}]}
            return reply("200 OK", json.dumps(manifest).encode(), "application/manifest+json")
        if path == "/fjord.json":
            return reply("200 OK", json.dumps(summary(load()), ensure_ascii=False).encode(), "application/json")
        if path not in ("/", "/fjord"):
            return reply("404 Not Found")
        version = ARCHIVE.stat().st_mtime_ns if ARCHIVE.exists() else 0
        data = load()
        data["version"] = str(version)
        data["provider"] = config["source"]
        if path == "/fjord":
            page = standalone([data], names=("我", "伙伴", "小橘"), live=True).encode()
        else:
            template = (ROOT / "weekly.html").read_text(encoding="utf-8")
            template = template.replace("<!-- private-game -->", '<a class="import" href="/fjord">极光小屋</a>')
            page = template.replace("__HEALTH_RECORDS__", json.dumps(data).replace("<", r"\u003c")).encode()
        if "gzip" in env.get("HTTP_ACCEPT_ENCODING", ""):
            return reply("200 OK", gzip.compress(page, 4), "text/html; charset=utf-8",
                         [("Content-Encoding", "gzip"), ("Vary", "Accept-Encoding")])
        return reply("200 OK", page, "text/html; charset=utf-8")
    return app


if __name__ == "__main__":
    os.umask(0o077)
    HOME.mkdir(mode=0o700, parents=True, exist_ok=True)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["garmin", "apple", "serve", "sync", "import"])
    parser.add_argument("file", nargs="?", type=Path)
    args = parser.parse_args()
    if args.action in ("garmin", "apple"):
        with writer():
            setup(args.action)
    else:
        config = read(CONFIG)
        if args.action == "serve":
            from waitress import serve
            if config["source"] == "garmin":
                threading.Thread(target=schedule, args=(config,), daemon=True).start()
            serve(application(config), host=os.getenv("WATCH_BIND", "127.0.0.1"), port=8787,
                  max_request_body_size=16 * 1024 * 1024)
        elif args.action == "sync" and config["source"] == "garmin":
            sync(config)
            print(load()["sync"]["status"])
        elif args.action == "import" and config["source"] == "apple" and args.file:
            with writer():
                archive = load()
                if args.file.suffix.lower() == ".zip":
                    count = apple_export(args.file, archive)
                else:
                    count = import_apple(archive, read(args.file))
                archive["updated_at"] = now().isoformat(timespec="minutes")
                write_archive(ARCHIVE, archive)
            print("Accepted:", count)
        else:
            parser.error("Check configured source and file argument")
