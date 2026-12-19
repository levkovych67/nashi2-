#!/usr/bin/env bash
# Prototype check for the nginx SSI head fragment (task 0.1 of seo-server-meta).
# Run from the repo root:  MSYS_NO_PATHCONV=1 bash openspec/changes/seo-server-meta/prototypes/ssi/run.sh
# Starts three nginx:1.27-alpine containers from the same default.conf (only the fragment upstream differs):
#   working backend (fake, in the same container), refused backend (127.0.0.1:9), silent backend (nc on 9002).
# Prints "OK <name>" or "FAIL <name>: <details>" per check; exit 1 on any FAIL.
set -u

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && (pwd -W 2>/dev/null || pwd))"
IMAGE=nginx:1.27-alpine
C_OK=ssi-proto-ok;         P_OK=18080
C_REFUSED=ssi-proto-refused; P_REFUSED=18081
C_SILENT=ssi-proto-silent;   P_SILENT=18082

cleanup() { docker rm -f "$C_OK" "$C_REFUSED" "$C_SILENT" >/dev/null 2>&1; }
trap cleanup EXIT
cleanup

FAILS=0
OKS=0
ok()   { echo "OK $1"; OKS=$((OKS + 1)); }
fail() { echo "FAIL $1: $2"; FAILS=$((FAILS + 1)); }

start() { # name port upstream
  MSYS_NO_PATHCONV=1 docker run -d --name "$1" -p "$2:80" -e "SEO_BACKEND=$3" \
    -v "$here/default.conf:/etc/nginx/templates/default.conf.template:ro" \
    -v "$here/html:/usr/share/nginx/html:ro" "$IMAGE" >/dev/null
}

wait_ready() { # port
  local i code
  for i in $(seq 1 60); do
    # a missing asset is answered by nginx alone: the probe never touches the backend (or the silent listener)
    code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$1/assets/ready" || true)
    [ "$code" != "000" ] && return 0
    sleep 0.5
  done
  echo "nginx on port $1 did not come up" >&2
  return 1
}

# req <port> <path> [curl args...] sets CODE, TIME, BODY (body read into a variable, no temp files)
req() {
  local port=$1 path=$2 out meta
  shift 2
  out=$(curl -s -w $'\n__META__%{http_code} %{time_total}' "$@" "http://127.0.0.1:$port$path")
  meta=${out##*__META__}
  BODY=${out%$'\n'__META__*}
  CODE=${meta%% *}
  TIME=${meta##* }
}

# hdrs <port> <path> [curl args...] sets HDRS (response headers, \r stripped)
hdrs() {
  local port=$1 path=$2
  shift 2
  HDRS=$(curl -s -D - -o /dev/null "$@" "http://127.0.0.1:$port$path" | tr -d '\r')
  HDRS="$HDRS"$'\n' # command substitution drops the last newline; keep one so every header line ends with it
}

contains() { [[ $1 == *"$2"* ]]; }
lt() { awk -v t="$1" -v m="$2" 'BEGIN { exit !(t < m) }'; }
ge() { awk -v t="$1" -v m="$2" 'BEGIN { exit !(t >= m) }'; }

start "$C_OK" "$P_OK" 127.0.0.1:9001
start "$C_REFUSED" "$P_REFUSED" 127.0.0.1:9
start "$C_SILENT" "$P_SILENT" 127.0.0.1:9002

# The silent upstream: accepts connections and never answers, so the request ends on proxy_read_timeout, not on a
# refusal. busybox `nc -lk` is persistent only together with -e (without -e it closes the listening socket after the
# first connection, and later connections are refused at once); -e runs a program that never writes to the socket.
docker exec -d "$C_SILENT" sh -c 'nc -lk -p 9002 -e /bin/sleep 86400' >/dev/null 2>&1

for p in "$P_OK" "$P_REFUSED" "$P_SILENT"; do
  wait_ready "$p" || { echo "FAIL startup: nginx on port $p not reachable"; exit 1; }
done
if ! docker exec "$C_SILENT" sh -c 'netstat -lnt | grep -q ":9002 "'; then
  echo "FAIL startup: the silent listener is not listening on 9002"
  exit 1
fi

# 1. the fragment sees the original URI with its query, not /index.html
req $P_OK '/about?x=1&y=2'
if [ "$CODE" = 200 ] && contains "$BODY" 'content="/about?x=1&y=2"' && ! contains "$BODY" 'content="/index.html"'; then
  ok fragment-sees-original-uri
else
  fail fragment-sees-original-uri "code=$CODE body=$BODY"
fi

# 2. unknown path: 404 with the fragment inserted
req $P_OK /xyz
if [ "$CODE" = 404 ] && contains "$BODY" 'data-seo' && contains "$BODY" 'content="/xyz"' && contains "$BODY" 'id="root"'; then
  ok unknown-path-404-with-fragment
else
  fail unknown-path-404-with-fragment "code=$CODE body=$BODY"
fi

# 3. the shell is not reachable directly
req $P_OK /index.html
if [ "$CODE" = 404 ]; then ok index-html-direct-404; else fail index-html-direct-404 "code=$CODE"; fi

# 4. failing backends: page keeps its code, no fragment, no SSI error text, fast
for pair in "refused:$P_REFUSED" "silent:$P_SILENT"; do
  kind=${pair%%:*}
  port=${pair##*:}
  for path_code in "/about:200" "/xyz:404"; do
    path=${path_code%%:*}
    want=${path_code##*:}
    name="backend-$kind$path"
    req "$port" "$path"
    problems=
    [ "$CODE" = "$want" ] || problems="$problems code=$CODE(want $want)"
    contains "$BODY" 'data-seo' && problems="$problems has-data-seo"
    contains "$BODY" 'an error occurred' && problems="$problems has-ssi-error-text"
    contains "$BODY" 'id="root"' || problems="$problems no-shell"
    lt "$TIME" 2.5 || problems="$problems time_total=$TIME(>=2.5)"
    if [ "$kind" = silent ]; then
      ge "$TIME" 0.9 || problems="$problems time_total=$TIME(<0.9, did not wait for the read timeout)"
    fi
    if [ -z "$problems" ]; then ok "$name"; else fail "$name" "$problems"; fi
  done
done

# 5. a backend 500 with a JSON body: the page has neither the body nor the fragment (on a 404 and on a 200 route)
problems=
for path_code in "/boom:404" "/m/boom:200"; do
  path=${path_code%%:*}
  want=${path_code##*:}
  req $P_OK "$path"
  [ "$CODE" = "$want" ] || problems="$problems $path:code=$CODE(want $want)"
  contains "$BODY" 'boom-body' && problems="$problems $path:json-body-leaked"
  contains "$BODY" 'data-seo' && problems="$problems $path:has-data-seo"
  contains "$BODY" 'id="root"' || problems="$problems $path:no-shell"
done
if [ -z "$problems" ]; then ok backend-500-body-not-leaked; else fail backend-500-body-not-leaked "$problems"; fi

# 6. HEAD answers with the same codes as GET
problems=
for path_code in "/about:200" "/xyz:404" "/index.html:404" "/:200"; do
  path=${path_code%%:*}
  want=${path_code##*:}
  head_code=$(curl -s -I -o /dev/null -w '%{http_code}' "http://127.0.0.1:$P_OK$path")
  req $P_OK "$path"
  { [ "$head_code" = "$want" ] && [ "$CODE" = "$want" ]; } || problems="$problems $path:head=$head_code,get=$CODE(want $want)"
done
if [ -z "$problems" ]; then ok head-same-codes-as-get; else fail head-same-codes-as-get "$problems"; fi

# 7. a missing file under /assets/ is a plain 404, not the shell
req $P_OK /assets/missing.js
if [ "$CODE" = 404 ] && ! contains "$BODY" 'id="root"'; then ok missing-asset-404-no-shell; else fail missing-asset-404-no-shell "code=$CODE body=$BODY"; fi

# 8. the client's Accept never reaches the backend
req $P_OK /about -H 'Accept: application/json'
if contains "$BODY" 'name="x-accept" content="text/html"' && ! contains "$BODY" 'application/json'; then
  ok client-accept-not-forwarded
else
  fail client-accept-not-forwarded "code=$CODE body=$BODY"
fi

# 9. conditional requests do not turn the SSI page into a 304 (the SSI filter strips ETag and Last-Modified);
#    `If-None-Match: *` is the known exception, see README
problems=
req $P_OK /about -H 'If-None-Match: "abc"'
{ [ "$CODE" = 200 ] && contains "$BODY" 'data-seo'; } || problems="$problems inm-abc:code=$CODE"
req $P_OK /about -H 'If-Modified-Since: Fri, 01 Jan 2100 00:00:00 GMT'
{ [ "$CODE" = 200 ] && contains "$BODY" 'data-seo'; } || problems="$problems ims-2100:code=$CODE"
if [ -z "$problems" ]; then ok conditional-get-200-with-fragment; else fail conditional-get-200-with-fragment "$problems"; fi

# 10. a V1 address redirects with a relative Location
hdrs $P_OK /artists/x
if contains "$HDRS" 'HTTP/1.1 301' && [[ $HDRS == *$'\nLocation: /'$'\n'* ]]; then
  ok v1-redirect-relative-location
else
  fail v1-redirect-relative-location "headers=$HDRS"
fi

echo "# $OKS OK, $FAILS FAIL" >&2
[ "$FAILS" -eq 0 ]
