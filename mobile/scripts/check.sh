#!/bin/bash
# Synthetic fixtures and loopback TLS only. No vendor credentials required.
set -euo pipefail
cd "$(dirname "$0")/.."
export PYTHONDONTWRITEBYTECODE=1
tmp="$(mktemp -d)"
trap 'rm -rf -- "$tmp"' EXIT

python3 scripts/xcodeproj.py --check
python3 scripts/bundle.py --check
node --test shared/tests/*.test.mjs tests/wx.test.cjs tests/cloud.test.cjs
python3 -m unittest discover -s tests -p 'test*.py'
swiftc -frontend -parse ios/Core/*.swift ios/Wrist/*.swift
swift test --package-path ios --scratch-path "$tmp/Swift" --cache-path "$tmp/cache" \
  --config-path "$tmp/config" --security-path "$tmp/security" --jobs 3
swiftc ios/Core/*.swift tests/PhoneProbe.swift tests/LoopbackProtocol.swift -o "$tmp/phone"
python3 tests/roundtrip.py "$tmp/phone"
node scripts/preview/build.cjs "$tmp/Wrist-Demo.html"
echo 'Passed local checks. Use scripts/check-apple.sh and real devices before release.'
