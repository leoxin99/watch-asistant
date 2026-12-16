"""The server is trusted by its owner. Encrypt payloads at rest, with identity and revision bound as AAD."""

from __future__ import annotations
import hashlib
import json
import os
import secrets
import sqlite3
import stat
import time
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone, timedelta
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from .schema import Update

MAX_BODY = 4 * 1024 * 1024
CST = timezone(timedelta(hours=8))
PAIR_SECONDS = 600
SESSION_SECONDS = 90 * 86400


@dataclass(frozen=True)
class Limits:
    daily: int = 6
    monthly: int = 100
    global_monthly: int = 200


class Refused(Exception):
    def __init__(self, code: str, status: int = 400):
        super().__init__(code)
        self.code, self.status = code, status


def digest(text: str) -> bytes:
    return hashlib.sha256(text.encode("ascii")).digest()


def compact(obj) -> bytes:
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False, allow_nan=False).encode()


def private_dir(path: Path):
    path.mkdir(parents=True, mode=0o700, exist_ok=True)
    if (
        path.is_symlink()
        or not path.is_dir()
        or (os.name == "posix" and (path.stat().st_uid != os.getuid() or path.stat().st_mode & 0o077))
    ):
        raise RuntimeError("Select a private, owner-only state directory (chmod 700).")


class Vault:
    def __init__(
        self,
        directory: Path,
        *,
        create=False,
        keyfile: Path | None = None,
        limits=Limits(),
        clock=time.time,
    ):
        private_dir(directory)
        self.path = directory / "records.sqlite3"
        keyfile = keyfile or directory / "master.key"
        if not keyfile.exists() and create and not self.path.exists():
            with os.fdopen(os.open(keyfile, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600), "wb") as handle:
                handle.write(secrets.token_bytes(32))
        if (
            not keyfile.exists()
            or keyfile.is_symlink()
            or not stat.S_ISREG(keyfile.stat().st_mode)
            or os.name == "posix"
            and keyfile.stat().st_mode & 0o077
        ):
            raise RuntimeError("Use init once, then supply the existing private 32-byte key (chmod 600).")
        key = keyfile.read_bytes()
        if len(key) != 32:
            raise RuntimeError("Wrong key length.")
        self.cipher = AESGCM(key)
        self.limits, self.clock = limits, clock
        if not self.path.exists() and create:
            self.path.touch(mode=0o600, exist_ok=False)
        if not self.path.is_file() or self.path.is_symlink():
            raise RuntimeError("Run init before starting the service.")
        if os.name == "posix":
            self.path.chmod(0o600)
        with self.tx() as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS profiles (
                   owner TEXT PRIMARY KEY, revision INTEGER NOT NULL, blob BLOB NOT NULL);
                CREATE TABLE IF NOT EXISTS credentials (
                   hash BLOB PRIMARY KEY, owner TEXT NOT NULL REFERENCES profiles ON DELETE CASCADE,
                   client TEXT NOT NULL, purpose TEXT NOT NULL, expires INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS sent (
                   owner TEXT NOT NULL REFERENCES profiles ON DELETE CASCADE,
                   hash BLOB NOT NULL, day TEXT NOT NULL, PRIMARY KEY(owner,hash));
                CREATE TABLE IF NOT EXISTS totals (month TEXT PRIMARY KEY, count INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS lookups (month TEXT PRIMARY KEY, count INTEGER NOT NULL);
                CREATE TABLE IF NOT EXISTS identity (proof BLOB NOT NULL);
            """)
            proof = db.execute("SELECT proof FROM identity").fetchone()
            if proof:
                self.cipher.decrypt(proof[0][:12], proof[0][12:], b"wrist-v1")
            elif create:
                nonce = secrets.token_bytes(12)
                db.execute(
                    "INSERT INTO identity VALUES (?)",
                    (nonce + self.cipher.encrypt(nonce, b"", b"wrist-v1"),),
                )
            else:
                raise RuntimeError("Initialize the service first.")

    @contextmanager
    def tx(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        try:
            db.execute("PRAGMA foreign_keys=ON")
            db.execute("PRAGMA secure_delete=ON")
            db.execute("BEGIN IMMEDIATE")
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def _pack(self, owner, revision, data):
        raw = compact(data)
        if len(raw) > MAX_BODY - 2048:
            raise Refused("large", 413)
        nonce = secrets.token_bytes(12)
        return nonce + self.cipher.encrypt(nonce, raw, f"{owner}|{revision}".encode())

    def _unpack(self, row):
        value = row["blob"]
        aad = f"{row['owner']}|{row['revision']}".encode()
        return json.loads(self.cipher.decrypt(value[:12], value[12:], aad))

    def create_profile(self):
        owner = secrets.token_hex(12)
        data = {"archive": None, "notes": {"meals": [], "edits": []}}
        with self.tx() as db:
            db.execute("INSERT INTO profiles VALUES (?,0,?)", (owner, self._pack(owner, 0, data)))
        return owner

    def issue(self, owner, client):
        if client not in ("ios", "wechat"):
            raise Refused("invalid")
        code = secrets.token_urlsafe(24)
        with self.tx() as db:
            if not db.execute("SELECT 1 FROM profiles WHERE owner=?", (owner,)).fetchone():
                raise Refused("unknown_profile")
            db.execute(
                "DELETE FROM credentials WHERE expires<=? OR (owner=? AND client=? AND purpose='pair')",
                (int(self.clock()), owner, client),
            )
            db.execute(
                "INSERT INTO credentials VALUES (?,?,?,'pair',?)",
                (digest(code), owner, client, int(self.clock()) + PAIR_SECONDS),
            )
        return code

    def pair(self, code, client):
        token = secrets.token_urlsafe(32)
        with self.tx() as db:
            now = int(self.clock())
            row = db.execute(
                "SELECT owner FROM credentials WHERE hash=? AND client=? AND purpose='pair' AND expires>?",
                (digest(code), client, now),
            ).fetchone()
            if not row:
                raise Refused("pair", 401)
            owner = row["owner"]
            # One active credential per platform, rotated only after successful redemption.
            db.execute("DELETE FROM credentials WHERE owner=? AND client=?", (owner, client))
            db.execute(
                "INSERT INTO credentials VALUES (?,?,?,'token',?)",
                (digest(token), owner, client, now + SESSION_SECONDS),
            )
        return {"token": token, "owner": owner}

    def _auth(self, db, token):
        row = db.execute(
            "SELECT owner,client FROM credentials WHERE hash=? AND purpose='token' AND expires>?",
            (digest(token), int(self.clock())),
        ).fetchone()
        if not row:
            raise Refused("session", 401)
        return row["owner"], row["client"]

    def check(self, token):
        with self.tx() as db:
            return self._auth(db, token)

    def revoke(self, owner, client):
        with self.tx() as db:
            return db.execute(
                "DELETE FROM credentials WHERE owner=? AND client=?", (owner, client)
            ).rowcount

    def logout(self, token):
        with self.tx() as db:
            self._auth(db, token)
            db.execute("DELETE FROM credentials WHERE hash=?", (digest(token),))

    def delete(self, token):
        with self.tx() as db:
            owner, role = self._auth(db, token)
            if role != "ios":
                raise Refused("readonly", 403)
            db.execute("DELETE FROM profiles WHERE owner=?", (owner,))

    def read(self, token):
        with self.tx() as db:
            owner, _ = self._auth(db, token)
            row = db.execute("SELECT * FROM profiles WHERE owner=?", (owner,)).fetchone()
            return {"revision": row["revision"], **self._unpack(row)}

    def save(self, token, change: Update):
        with self.tx() as db:
            owner, role = self._auth(db, token)
            if "archive" in change.model_fields_set and (role != "ios" or change.archive is None):
                raise Refused("readonly", 403)
            row = db.execute("SELECT * FROM profiles WHERE owner=?", (owner,)).fetchone()
            if row["revision"] != change.revision:
                raise Refused("changed", 409)
            data = self._unpack(row)
            notes = change.notes.model_dump()
            if change.archive is not None:
                data["archive"] = change.archive.model_dump(exclude_none=True, exclude_unset=True)
            data["notes"] = notes
            revision = change.revision + 1
            db.execute(
                "UPDATE profiles SET blob=?,revision=? WHERE owner=?",
                (self._pack(owner, revision, data), revision, owner),
            )
            return {"revision": revision}

    def _date(self):
        return datetime.fromtimestamp(self.clock(), tz=CST).date().isoformat()

    def before_lookup(self):
        # Aggregate server-side only. Do not associate queries with people or store vendor task IDs.
        with self.tx() as db:
            month = self._date()[:7]
            db.execute(
                "INSERT INTO lookups VALUES (?,1) ON CONFLICT(month) DO UPDATE SET count=count+1", (month,)
            )

    def usage(self):
        with self.tx() as db:
            month = self._date()[:7]
            submitted = db.execute("SELECT count FROM totals WHERE month=?", (month,)).fetchone()
            queried = db.execute("SELECT count FROM lookups WHERE month=?", (month,)).fetchone()
            return {
                "month": month,
                "submissions": submitted[0] if submitted else 0,
                "detail_requests": queried[0] if queried else 0,
            }

    def _limits(self, db, owner, day):
        month = day[:7]
        d, m = db.execute(
            "SELECT coalesce(sum(day=?),0),count(*) FROM sent WHERE owner=? AND day LIKE ?",
            (day, owner, month + "%"),
        ).fetchone()
        total = db.execute("SELECT count FROM totals WHERE month=?", (month,)).fetchone()
        n = total[0] if total else 0
        return {
            "day_left": max(0, self.limits.daily - d),
            "month_left": max(0, min(self.limits.monthly - m, self.limits.global_monthly - n)),
        }

    def balance(self, token):
        with self.tx() as db:
            owner, _ = self._auth(db, token)
            return self._limits(db, owner, self._date())

    def reserve(self, token, operation):
        # Reserve before the external side effect. Ambiguous timeouts also consume a slot.
        with self.tx() as db:
            owner, _ = self._auth(db, token)
            day = self._date()
            if db.execute(
                "SELECT 1 FROM sent WHERE owner=? AND hash=?", (owner, digest(operation))
            ).fetchone():
                raise Refused("duplicate", 409)
            if not min(self._limits(db, owner, day).values()):
                raise Refused("limit", 429)
            db.execute("INSERT INTO sent VALUES (?,?,?)", (owner, digest(operation), day))
            db.execute(
                "INSERT INTO totals VALUES (?,1) ON CONFLICT(month) DO UPDATE SET count=count+1", (day[:7],)
            )
            cutoff = (datetime.fromisoformat(day) - timedelta(days=62)).date().isoformat()
            db.execute("DELETE FROM sent WHERE day<?", (cutoff,))
            db.execute("DELETE FROM totals WHERE month<?", (cutoff[:7],))
            db.execute("DELETE FROM lookups WHERE month<?", (cutoff[:7],))
            return self._limits(db, owner, day)
