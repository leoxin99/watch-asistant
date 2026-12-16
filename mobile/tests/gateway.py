"""Optional acceptance check of the documented CLI and Caddyfile, on loopback only."""

import contextlib
import http.client
import json
import os
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import time
from roundtrip import certificate

ROOT = Path(__file__).resolve().parents[1]


def port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


@contextlib.contextmanager
def isolated(argv, host_port, env):
    # A process startup check only. No retries of any application or vendor request.
    with subprocess.Popen(argv, cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE) as p:
        try:
            deadline = time.monotonic() + 12
            while True:
                if p.poll() is not None or time.monotonic() > deadline:
                    raise AssertionError("Local process did not start")
                try:
                    with socket.create_connection(("127.0.0.1", host_port), timeout=0.1):
                        break
                except OSError:
                    time.sleep(0.05)
            yield
        finally:
            if p.poll() is None:
                p.terminate()
                try:
                    p.wait(timeout=4)
                except subprocess.TimeoutExpired:
                    p.kill()
                    p.wait()


def run():
    with tempfile.TemporaryDirectory() as name:
        tmp = Path(name).resolve()
        env = dict(os.environ, HOME=str(tmp), XDG_DATA_HOME=str(tmp), XDG_CONFIG_HOME=str(tmp))
        env.pop("BOOHEE_API_KEY", None)
        ca, key = certificate(tmp)
        context = ssl.create_default_context(cafile=ca)
        server, gate = port(), port()
        while gate == server:
            gate = port()
        origin = f"https://127.0.0.1:{gate}"
        settings = (ROOT / "service/Caddyfile").read_text()
        config = tmp / "Caddyfile"
        config.write_text(
            "{\n admin off\n auto_https off\n persist_config off\n}\n"
            + settings.replace("127.0.0.1:8787", f"127.0.0.1:{server}").replace(
                "wrist.example.org {", f'{origin} {{\n bind 127.0.0.1\n tls "{ca}" "{key}"'
            )
        )
        cli = [sys.executable, "-m", "service"]

        def admin(*args):
            return subprocess.check_output([*cli, *args], cwd=ROOT, env=env, text=True).strip()

        owner = admin("init")
        assert len(owner) == 24
        assert json.loads(admin("usage"))["submissions"] == 0

        def request(path, expected, method="GET", body=None, token=None):
            c = http.client.HTTPSConnection("127.0.0.1", gate, timeout=5, context=context)
            try:
                headers = {"Content-Type": "application/json"}
                if token:
                    headers["Authorization"] = "Bearer " + token
                c.request(method, path, json.dumps(body) if body else None, headers)
                r = c.getresponse()
                data = r.read()
                assert r.status == expected, (path, r.status)
                if expected != 404:
                    assert "no-store" in r.getheader("cache-control", "")
                    return json.loads(data)
            finally:
                c.close()

        def pair(role):
            address, code = admin("pair", owner, role, origin).split()
            assert address == origin
            r = request("/v1/pair", 200, "POST", {"client": role, "code": code})
            assert not r["photos"] and r["owner"] == owner
            return r["token"]

        with (
            isolated([*cli, "serve", "--port", str(server)], server, env),
            isolated(["caddy", "run", "--config", str(config), "--adapter", "caddyfile"], gate, env),
        ):
            request("/", 404)
            request("/v1/status", 401)
            phone = pair("ios")
            mini = pair("wechat")
            data = request("/v1/data", 200, token=phone)
            assert data["revision"] == 0 and data["archive"] is None
            archive = {
                "provider": "apple",
                "as_of": "2026-06-18",
                "coverage": {"activities": []},
                "sleep": [],
                "daily": [{"date": "2026-06-17", "steps": 1234}],
                "activities": [],
            }
            update = {"revision": 0, "archive": archive, "notes": data["notes"]}
            assert request("/v1/data", 200, "PUT", update, phone)["revision"] == 1
            assert request("/v1/data", 200, token=mini)["archive"] == archive
            admin("revoke", owner, "wechat")
            request("/v1/data", 401, token=mini)
            request("/v1/data", 200, "DELETE", token=phone)
            request("/v1/status", 401, token=phone)
        print("Caddy + service CLI OK. Verified TLS, access controls, archive, revocation and deletion.")


if __name__ == "__main__":
    run()
