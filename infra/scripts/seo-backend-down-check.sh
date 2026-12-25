#!/usr/bin/env bash
# Checks that nginx serves the pages without the SEO fragment, fast, when the backend does not answer:
# first with the backend process frozen (docker compose pause: connections hang until proxy_read_timeout),
# then with it stopped (connection refused). LOCAL stack only (docker compose project nashi-v2, profile web).
#
#   bash infra/scripts/seo-backend-down-check.sh http://127.0.0.1:4175
#
# The backend is brought back (unpause, up --wait) and nginx restarted on exit, whatever the result.
# Prints OK/FAIL per check; exit 0 and "backend-down: N checks passed", or exit 1.
set -uo pipefail

BASE=${1:-}
if [ -z "$BASE" ]; then
  echo "usage: $0 <base-url>   (local stack only)" >&2
  exit 1
fi
BASE=${BASE%/}
cd "$(dirname "$0")/../.."

COMPOSE=(docker compose -f infra/docker-compose.yml --profile web)
TMP=$(mktemp -d)

restore() {
  "${COMPOSE[@]}" unpause backend >/dev/null 2>&1
  "${COMPOSE[@]}" up -d --wait backend >/dev/null 2>&1
  "${COMPOSE[@]}" restart web >/dev/null 2>&1
  rm -rf "$TMP"
}
trap restore EXIT

PASSED=0
FAILS=0
ok() { echo "OK   $1"; PASSED=$((PASSED + 1)); }
fail() { echo "FAIL $1: $2"; FAILS=$((FAILS + 1)); }

# <name> <path> <want code> <min seconds or "">: one request; the page keeps its status, carries no fragment and no
# SSI error text, and answers in under 2.5 s (and, with a minimum, not before the read timeout of 1 s could fire)
probe() {
  local name=$1 path=$2 want=$3 min=$4 meta code time problems=
  meta=$(curl -s --max-time 20 -o "$TMP/body" -w '%{http_code} %{time_total}' "$BASE$path") || true
  code=${meta%% *}
  time=${meta##* }
  [ "$code" = "$want" ] || problems="$problems status=$code(want $want)"
  grep -qF 'data-seo' "$TMP/body" && problems="$problems has-data-seo"
  grep -qF 'an error occurred' "$TMP/body" && problems="$problems has-ssi-error-text"
  awk -v t="$time" 'BEGIN { exit !(t < 2.5) }' || problems="$problems time_total=$time(>=2.5)"
  if [ -n "$min" ]; then
    awk -v t="$time" -v m="$min" 'BEGIN { exit !(t >= m) }' || problems="$problems time_total=$time(<$min, did not wait for the read timeout)"
  fi
  if [ -z "$problems" ]; then ok "$name (${time}s)"; else fail "$name" "${problems# }"; fi
}

echo "backend silent (paused):"
"${COMPOSE[@]}" pause backend >/dev/null || { echo "FAIL could not pause the backend"; exit 1; }
probe "silent: /about" /about 200 0.9
probe "silent: /xyz" /xyz 404 0.9
"${COMPOSE[@]}" unpause backend >/dev/null

echo "backend stopped:"
"${COMPOSE[@]}" stop backend >/dev/null || { echo "FAIL could not stop the backend"; exit 1; }
probe "stopped: /about" /about 200 ""
probe "stopped: /xyz" /xyz 404 ""

echo
if [ "$FAILS" -eq 0 ]; then
  echo "backend-down: $PASSED checks passed"
  exit 0
fi
echo "backend-down: $FAILS failed, $PASSED passed"
exit 1
