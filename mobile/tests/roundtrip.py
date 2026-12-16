"""TLS loopback only. No real photo, Apple account or API key. Run from mobile/."""

import datetime
import ipaddress
import json
import os
import pathlib
import socket
import subprocess
import sys
import tempfile
import threading
import time

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
import uvicorn

root = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
from service.app import build  # noqa: E402
from service.vault import Vault  # noqa: E402


def certificate(directory):
    identity = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    label = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "Wrist-local-test")])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(label)
        .issuer_name(label)
        .public_key(identity.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - datetime.timedelta(minutes=5))
        .not_valid_after(now + datetime.timedelta(hours=1))
        .add_extension(
            x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), False
        )
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), True)
        .sign(identity, hashes.SHA256())
    )
    certpath, keypath = directory / "local.pem", directory / "local.key"
    certpath.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    keypath.write_bytes(
        identity.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
        )
    )
    return str(certpath), str(keypath)


def run():
    with tempfile.TemporaryDirectory() as tmp, socket.socket() as sock:
        path = pathlib.Path(tmp)
        vault = Vault(path / "account", create=True)
        profile = vault.create_profile()
        sock.bind(("127.0.0.1", 0))
        origin = "https://127.0.0.1:" + str(sock.getsockname()[1])
        cert, key = certificate(path)
        calls = []

        def fake(image):
            calls.append(len(image))
            return [
                {
                    "name": "合成测试食物",
                    "amount": 200,
                    "kcal": 120,
                    "protein": 4,
                    "carbs": 19,
                    "fat": 1,
                    "fiber": None,
                }
            ]

        config = uvicorn.Config(
            build(vault, fake),
            ssl_certfile=cert,
            ssl_keyfile=key,
            access_log=False,
            log_level="error",
            proxy_headers=False,
        )
        server = uvicorn.Server(config)
        worker = threading.Thread(target=lambda: server.run(sockets=[sock]), daemon=True)
        worker.start()
        try:
            deadline = time.monotonic() + 10
            while not server.started:
                if time.monotonic() > deadline:
                    raise AssertionError("Loopback did not start")
                time.sleep(0.01)
            assert origin.startswith("https://127.0.0.1:")
            env = dict(
                os.environ,
                NODE_EXTRA_CA_CERTS=cert,
                SSL_CERT_FILE=cert,
                CURL_CA_BUNDLE=cert,
                NO_PROXY="127.0.0.1",
                no_proxy="127.0.0.1",
            )
            args = dict(
                origin=origin, ios=vault.issue(profile, "ios"), wechat=vault.issue(profile, "wechat")
            )
            subprocess.run(
                ["node", str(root / "tests" / "peer.cjs")],
                input=json.dumps(args),
                cwd=root,
                env=env,
                text=True,
                timeout=35,
                check=True,
            )
            assert len(calls) == 1
            assert not vault.revoke(profile, "wechat")
            assert not vault.revoke(profile, "ios")
            if len(sys.argv) == 2:
                profile = vault.create_profile()
                line = origin + " " + vault.issue(profile, "ios")
                subprocess.run(
                    [sys.argv[1]], input=line + "\n", env=env, cwd=root, text=True, timeout=30, check=True
                )
            print("Private loopback completed. Single synthetic recognition and no external provider.")
        finally:
            server.should_exit = True
            worker.join(5)
            assert not worker.is_alive()


if __name__ == "__main__":
    run()
