#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
case "${1:-}" in
  garmin|apple) source_name="$1" ;;
  *) echo 'Usage: sh deploy.sh garmin|apple your.domain'; exit 1 ;;
esac
case "${2:-}" in
  ''|*[!A-Za-z0-9.-]*) echo 'Enter the hostname without https://'; exit 1 ;;
esac
if [ -e .env ]; then
  grep -Fxq "WATCH_DOMAIN=$2" .env || { echo 'Existing .env: check WATCH_DOMAIN'; exit 1; }
else
  printf 'WATCH_DOMAIN=%s\n' "$2" > .env
fi
docker compose build watch
docker compose run --rm --no-deps watch "$source_name"
docker compose up -d
echo "https://$2/   ·   username: watch"
echo 'Read the dashboard password and optional Apple token on this private terminal:'
docker compose exec -T watch python -c 'import json; c=json.load(open("/data/config.json")); print("Password:", c["password"]); print("Apple token:", c.get("upload_token", "N/A"))'
