#!/usr/bin/env bash
# Smoke check of the SEO behaviour behind nginx: robots.txt, sitemap.xml, the per-page head fragment, route statuses,
# V1 redirects. Read-only: it only sends GET/HEAD requests.
#
#   SEO_SITE_BASE=http://localhost:4175 bash infra/scripts/seo-smoke.sh http://127.0.0.1:4175   # local stack
#   SEO_SITE_BASE=https://nashi.now     bash infra/scripts/seo-smoke.sh https://nashi.now        # after a deploy
#
# SEO_SITE_BASE is the expected nashi.site-base-url (required). SEO_SMOKE_SLUG is a published musician's slug; without
# it the first one from /api/v2/musicians?size=1 is used (locally: infra/scripts/seo-smoke-seed.sh adds one).
# Prints OK/FAIL per check; exit 0 and "seo smoke: N checks passed", or exit 1 and the list of failed checks.
set -uo pipefail

BASE=${1:-}
SITE=${SEO_SITE_BASE:-}
if [ -z "$BASE" ] || [ -z "$SITE" ]; then
  echo "usage: SEO_SITE_BASE=<expected nashi.site-base-url> $0 <base-url>" >&2
  exit 1
fi
BASE=${BASE%/}
SITE=${SITE%/}

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

PASSED=0
FAILED=()

# check <name> <command...>: runs the command, prints OK/FAIL (with the command's output as the detail), never exits.
check() {
  local name=$1 out
  shift
  if out=$("$@" 2>&1); then
    echo "OK   $name"
    PASSED=$((PASSED + 1))
  else
    echo "FAIL $name${out:+ -- $out}"
    FAILED+=("$name")
  fi
}

# fetch <name> <path> [curl args...]: the body goes to $TMP/<name>.b, the headers (\r removed) to $TMP/<name>.h,
# the status code to $TMP/<name>.c; the body is read from the file afterwards, never through a pipe.
fetch() {
  local name=$1 path=$2 code
  shift 2
  code=$(curl -s --max-time 20 -D "$TMP/$name.h.raw" -o "$TMP/$name.b" -w '%{http_code}' "$@" "$BASE$path") || true
  echo "${code:-000}" > "$TMP/$name.c"
  if [ -f "$TMP/$name.h.raw" ]; then tr -d '\r' < "$TMP/$name.h.raw" > "$TMP/$name.h"; else : > "$TMP/$name.h"; fi
  [ -f "$TMP/$name.b" ] || : > "$TMP/$name.b"
}

code_of() { cat "$TMP/$1.c"; }

# hdr <name> <Header>: the value of the first such response header (case-insensitive)
hdr() { grep -i -m1 "^$2:" "$TMP/$1.h" | sed 's/^[^:]*: *//'; }

code_is() { # <name> <code>
  local got
  got=$(code_of "$1")
  [ "$got" = "$2" ] || { echo "status $got, want $2"; return 1; }
}

starts_with() { # <value> <prefix> <what>
  case $1 in "$2"*) return 0 ;; esac
  echo "$3 is '$1', want it to start with '$2'"
  return 1
}

contains() { # <value> <part> <what>
  case $1 in *"$2"*) return 0 ;; esac
  echo "$3 is '$1', want it to contain '$2'"
  return 1
}

equals() { # <value> <want> <what>
  [ "$1" = "$2" ] || { echo "$3 is '$1', want '$2'"; return 1; }
}

body_has() { # <name> <fixed text>
  grep -qF -- "$2" "$TMP/$1.b" || { echo "body has no '$2'"; return 1; }
}

body_lacks() { # <name> <fixed text>
  if grep -qF -- "$2" "$TMP/$1.b"; then echo "body has '$2'"; return 1; fi
}

# the content of <meta data-seo property|name="key" content="...">, "" when the tag is absent
meta_content() { # <name> <attribute> <key>
  sed -n "s/.*<meta data-seo $2=\"$3\" content=\"\([^\"]*\)\".*/\1/p;T;q" "$TMP/$1.b"
}

canonical_of() { # <name>
  sed -n 's/.*<link data-seo rel="canonical" href="\([^"]*\)".*/\1/p;T;q' "$TMP/$1.b"
}

head_of() { # <name>: the <head> element of the body
  sed -n '/<head/,/<\/head>/p' "$TMP/$1.b"
}

# ---------------------------------------------------------------------------------------------------------------------
# Which musician to look at, and how many are published (the sitemap must list all of them)
fetch musicians '/api/v2/musicians?size=1'
TOTAL=$(grep -o '"totalItems":[0-9]*' "$TMP/musicians.b" | grep -o '[0-9]*$' || true)
SLUG=${SEO_SMOKE_SLUG:-}
if [ -z "$SLUG" ]; then
  SLUG=$(grep -o '"slug":"[^"]*"' "$TMP/musicians.b" | sed -n 's/^"slug":"\(.*\)"$/\1/p;q' || true)
fi
if [ -z "$SLUG" ]; then
  echo "no published musician: run infra/scripts/seo-smoke-seed.sh" >&2
  exit 1
fi
echo "smoke target: $BASE, expected site base: $SITE, musician: $SLUG, published: ${TOTAL:-?}"

# ---------------------------------------------------------------------------------------------------------------------
fetch robots /robots.txt
check "robots.txt: 200" code_is robots 200
check "robots.txt: text/plain" starts_with "$(hdr robots Content-Type)" text/plain "Content-Type"
check "robots.txt: has Sitemap:" body_has robots "Sitemap:"

fetch sitemap /sitemap.xml
check "sitemap.xml: 200" code_is sitemap 200
check "sitemap.xml: application/xml" starts_with "$(hdr sitemap Content-Type)" application/xml "Content-Type"
check "sitemap.xml: starts with <?xml" equals "$(head -c 5 "$TMP/sitemap.b")" '<?xml' "first bytes"
check "sitemap.xml: first <loc> is the site root" \
  equals "$(sed -n 's/.*<loc>\([^<]*\)<\/loc>.*/\1/p;T;q' "$TMP/sitemap.b")" "$SITE/" "first <loc>"
sitemap_count() {
  local n want
  n=$(grep -o '<loc>' "$TMP/sitemap.b" | wc -l | tr -d ' ')
  [ -n "$TOTAL" ] || { echo "no totalItems in /api/v2/musicians?size=1"; return 1; }
  want=$((TOTAL + 2))
  [ "$n" = "$want" ] || { echo "$n <loc>, want $want (totalItems $TOTAL + / + /about)"; return 1; }
}
check "sitemap.xml: <loc> count = published + 2" sitemap_count

# ---------------------------------------------------------------------------------------------------------------------
fetch home /
check "/: 200" code_is home 200
check "/: og:title" body_has home 'property="og:title"'
check "/: WebSite JSON-LD" body_has home 'WebSite'
check "/: og:image is the default image" \
  equals "$(meta_content home property og:image)" "$SITE/og/og-default.jpg" "og:image"

fetch about /about
fetch suggest /suggest

# the og:image of each brand page is reachable through the base URL and is a JPEG
og_image_serves() { # <fetch name of the page>
  local url path
  url=$(meta_content "$1" property og:image)
  case $url in "$SITE"/*) ;; *) echo "og:image '$url' does not start with $SITE/"; return 1 ;; esac
  path=${url#"$SITE"}
  fetch "img_$1" "$path"
  code_is "img_$1" 200 || return 1
  starts_with "$(hdr "img_$1" Content-Type)" image/jpeg "Content-Type of $path"
}
check "/: og:image is served as image/jpeg" og_image_serves home
check "/about: og:image is served as image/jpeg" og_image_serves about
check "/suggest: og:image is served as image/jpeg" og_image_serves suggest

# ---------------------------------------------------------------------------------------------------------------------
fetch musician "/m/$SLUG"
check "/m/<slug>: 200" code_is musician 200
check "/m/<slug>: og:title" body_has musician 'property="og:title"'
check "/m/<slug>: ld+json" body_has musician 'application/ld+json'
check "/m/<slug>: Cache-Control no-cache" contains "$(hdr musician Cache-Control)" no-cache "Cache-Control"
check "/m/<slug>: canonical" equals "$(canonical_of musician)" "$SITE/m/$SLUG" "canonical"

fetch musician_missing /m/takoho-nemaie
check "/m/takoho-nemaie: 200" code_is musician_missing 200
check "/m/takoho-nemaie: noindex" body_has musician_missing '<meta data-seo name="robots" content="noindex">'

check "/suggest: 200" code_is suggest 200
check "/suggest: noindex" body_has suggest '<meta data-seo name="robots" content="noindex">'

fetch about_slash /about/
check "/about/: 200" code_is about_slash 200
check "/about/: canonical has no trailing slash" equals "$(canonical_of about_slash)" "$SITE/about" "canonical"

# the Cyrillic titles survive the SSI include and gzip
fetch about_gz /about --compressed
check "/about gzip: 200" code_is about_gz 200
check "/about gzip: response is gzip" equals "$(hdr about_gz Content-Encoding)" gzip "Content-Encoding"
check "/about gzip: data-seo" body_has about_gz 'data-seo'
check "/about gzip: title" body_has about_gz '<title data-seo>Про проєкт — Наші</title>'

fetch xyz /xyz
check "/xyz: 404" code_is xyz 404
check "/xyz: noindex" body_has xyz '<meta data-seo name="robots" content="noindex">'
fetch xyz_gz /xyz --compressed
check "/xyz gzip: 404" code_is xyz_gz 404
check "/xyz gzip: response is gzip" equals "$(hdr xyz_gz Content-Encoding)" gzip "Content-Encoding"
check "/xyz gzip: data-seo" body_has xyz_gz 'data-seo'
check "/xyz gzip: title" body_has xyz_gz '<title data-seo>Сторінку не знайдено — Наші</title>'

# ---------------------------------------------------------------------------------------------------------------------
# Paths that are not routes of the app
i=0
for p in /llms.txt /index.html /m/a/b /artistsx; do
  i=$((i + 1))
  fetch "notfound_$i" "$p"
  check "$p: 404" code_is "notfound_$i" 404
done

fetch asset_missing /assets/nope.js
check "/assets/nope.js: 404" code_is asset_missing 404
check "/assets/nope.js: not the shell" body_lacks asset_missing 'id="root"'
fetch geo_missing /geo/nope.geojson
check "/geo/nope.geojson: 404" code_is geo_missing 404
check "/geo/nope.geojson: not the shell" body_lacks geo_missing 'id="root"'

# the client's Accept never reaches the backend: the fragment is there and no JSON error body is in the <head>
fetch about_json /about -H 'Accept: application/json'
head_has_no_status() {
  local h
  h=$(head_of about_json)
  [ -n "$h" ] || { echo "no <head> in the response"; return 1; }
  case $h in *'"status"'*) echo '<head> contains "status"'; return 1 ;; esac
}
check "/about with Accept: application/json: <head> without \"status\"" head_has_no_status
check "/about with Accept: application/json: data-seo" body_has about_json 'data-seo'

# a conditional request still gets the page with its fragment
fetch musician_inm "/m/$SLUG" -H 'If-None-Match: "abc"'
check "/m/<slug> with If-None-Match: 200" code_is musician_inm 200
check "/m/<slug> with If-None-Match: data-seo" body_has musician_inm 'data-seo'

# ---------------------------------------------------------------------------------------------------------------------
# V1 addresses and internal endpoints
fetch v1_artists /artists/x
check "/artists/x: 301" code_is v1_artists 301
check "/artists/x: Location /" equals "$(hdr v1_artists Location)" / "Location"
fetch v1_submit /submit/artist
check "/submit/artist: 301" code_is v1_submit 301
check "/submit/artist: Location /suggest" equals "$(hdr v1_submit Location)" /suggest "Location"

fetch seo_head /__seo/head
check "/__seo/head: 404" code_is seo_head 404
fetch internal_head /internal/seo/head
check "/internal/seo/head: 404" code_is internal_head 404
check "/internal/seo/head: the shell, not the backend" body_has internal_head 'id="root"'

# ---------------------------------------------------------------------------------------------------------------------
fetch og_default /og/og-default.jpg
check "/og/og-default.jpg: 200" code_is og_default 200
check "/og/og-default.jpg: image/jpeg" starts_with "$(hdr og_default Content-Type)" image/jpeg "Content-Type"

# the first hashed script named by the page is cached for good
FIRST_JS=$(grep -o '/assets/[^"]*\.js' "$TMP/home.b" | sed -n '1p;q' || true)
js_immutable() {
  [ -n "$FIRST_JS" ] || { echo "no /assets/*.js in the HTML of /"; return 1; }
  fetch first_js "$FIRST_JS"
  code_is first_js 200 || return 1
  contains "$(hdr first_js Cache-Control)" immutable "Cache-Control of $FIRST_JS"
}
check "first /assets/*.js from /: immutable" js_immutable

fetch head_xyz /xyz -I
check "HEAD /xyz: 404" code_is head_xyz 404
fetch head_musician "/m/$SLUG" -I
check "HEAD /m/<slug>: 200" code_is head_musician 200

# ---------------------------------------------------------------------------------------------------------------------
no_ssi_errors() {
  local hits
  hits=$(grep -lF 'an error occurred while processing the directive' "$TMP"/*.b "$TMP"/*.h 2>/dev/null || true)
  [ -z "$hits" ] || { echo "SSI error text in: $hits"; return 1; }
}
check "no response contains the SSI error text" no_ssi_errors

echo
if [ "${#FAILED[@]}" -eq 0 ]; then
  echo "seo smoke: $PASSED checks passed"
  exit 0
fi
echo "seo smoke: ${#FAILED[@]} failed, $PASSED passed"
printf 'FAILED: %s\n' "${FAILED[@]}"
exit 1
