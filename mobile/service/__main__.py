"""Management commands run on the trusted server only. Codes are printed once to its operator."""

import argparse
import getpass
import json
import os
from pathlib import Path
import re
from urllib.parse import urlsplit
import uvicorn

from .app import build
from . import vision
from .boohee import recognize
from .vault import Limits, Vault, Refused


def positive(v):
    n = int(v)
    if n < 1:
        raise argparse.ArgumentTypeError("Use a positive integer.")
    return n


def origin(s):
    u = urlsplit(s)
    if not re.fullmatch(r"https://[a-zA-Z0-9.-]+(?::[0-9]{1,5})?/?", s) or not u.hostname or u.port == 0:
        raise argparse.ArgumentTypeError("Supply only the HTTPS origin, without a path or query.")
    return s.rstrip("/")


def main():
    os.umask(0o077)
    cli = argparse.ArgumentParser(description="Private Wrist server")
    cli.add_argument("--state", type=Path, default=Path.home() / ".wrist-mobile")
    cli.add_argument(
        "--keyfile", type=Path, help="Store a separate 32-byte file outside the database directory"
    )
    commands = cli.add_subparsers(dest="command", required=True)
    commands.add_parser("init", help="Create an independent profile and print its ID")
    commands.add_parser(
        "usage", help="Local estimate of this month's submissions and detail checks across all profiles"
    )
    for name in ("pair", "revoke"):
        command = commands.add_parser(name)
        command.add_argument("owner")
        command.add_argument("client", choices=["ios", "wechat"])
        if name == "pair":
            command.add_argument("origin", type=origin)
    serve = commands.add_parser("serve")
    serve.add_argument("--enable-photo", action="store_true")
    serve.add_argument("--provider", choices=("boohee", *vision.PROVIDERS), default="boohee",
                       help="Photo service. No automatic failover. --checks affects only Boohee.")
    serve.add_argument(
        "--checks",
        type=int,
        choices=range(1, 7),
        default=6,
        help="Maximum detail requests per image. Lower this if charged per request.",
    )
    serve.add_argument("--daily", type=positive, default=6)
    serve.add_argument("--monthly", type=positive, default=100)
    serve.add_argument("--global-monthly", type=positive, default=200)
    serve.add_argument("--port", type=int, default=8787)
    args = cli.parse_args()
    serving = args.command == "serve"
    limits = Limits(args.daily, args.monthly, args.global_monthly) if serving else Limits()
    root = Path(__file__).resolve().parents[1]
    if any(p and p.resolve().is_relative_to(root) for p in (args.state, args.keyfile)):
        cli.error("Use a private path outside the project for state and keys.")
    vault = Vault(args.state.resolve(), create=args.command == "init", limits=limits, keyfile=args.keyfile)
    if not serving:
        if args.command == "init":
            print(vault.create_profile())
        elif args.command == "usage":
            print(json.dumps(vault.usage()))
        elif args.command == "pair":
            print(args.origin, vault.issue(args.owner, args.client))
        else:
            print("Revoked", vault.revoke(args.owner, args.client))
        return
    handler = None
    if args.enable_photo:
        variable = "BOOHEE_API_KEY" if args.provider == "boohee" else vision.PROVIDERS[args.provider]["env"]
        key = os.environ.get(variable) or getpass.getpass(f"{args.provider} key (hidden): ")
        if not key or not key.isascii() or any(c.isspace() for c in key):
            cli.error("Missing or invalid key. Start without --enable-photo for private sync alone.")

        def handler(jpeg):
            if args.provider != "boohee":
                return vision.recognize(jpeg, key, args.provider)
            return recognize(jpeg, key, checks=args.checks, before_lookup=vault.before_lookup)

    uvicorn.run(
        build(vault, handler, provider=args.provider),
        host="127.0.0.1",
        port=args.port,
        access_log=False,
        server_header=False,
        proxy_headers=False,
        limit_concurrency=24,
        log_level="warning",
    )


if __name__ == "__main__":
    try:
        main()
    except Refused as e:
        raise SystemExit(e.code) from None
