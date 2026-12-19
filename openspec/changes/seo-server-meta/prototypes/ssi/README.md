# Prototype: nginx SSI head fragment (task 0.1)

Throwaway-but-committed check of the assumptions behind `seo-server-meta` D1/D10, run on a live `nginx:1.27-alpine`
(1.27.5). Task 3.2 copies the location blocks of `default.conf` into `infra/nginx/web.conf`.

Run from the repo root (Docker Desktop must be running):

    MSYS_NO_PATHCONV=1 bash openspec/changes/seo-server-meta/prototypes/ssi/run.sh

It starts three containers from the same `default.conf` (host ports 18080-18082, removed on exit). They differ only in
the fragment upstream, passed as `SEO_BACKEND` and substituted by the nginx image's envsubst of
`/etc/nginx/templates/*.template` (in `web.conf` the line is `proxy_pass http://backend:8080/internal/seo/head;`):

| container | upstream | meaning |
|---|---|---|
| `ssi-proto-ok` | `127.0.0.1:9001` | fake backend, the second `server` in `default.conf`: echoes `X-Seo-Path` and `Accept`; a path ending in `boom` gets a 500 with a JSON body |
| `ssi-proto-refused` | `127.0.0.1:9` | closed port, instant `connection refused` |
| `ssi-proto-silent` | `127.0.0.1:9002` | listener that accepts and never answers, so `proxy_read_timeout` fires |

## Winning variant for passing the URI

Verbatim, in `location = /__seo/head`:

    proxy_set_header X-Seo-Path $request_uri;

`$request_uri` in the SSI subrequest is the client's original URI with its query (`/about?x=1&y=2`), also after
`try_files /index.html` and after `error_page 404 /index.html`. The fallback `set $seo_path $request_uri;` in the outer
locations was not needed and is not in the config. Task 3.2 copies the `proxy_set_header X-Seo-Path $request_uri;` line.

## How the backend's error body stays out of the fragment

`location = /__seo/head` has `proxy_intercept_errors on;` and
`error_page 300 301 302 303 304 307 308 400 401 403 404 405 406 409 410 413 415 429 500 501 502 503 504 =200 /__seo/empty;`,
and `location = /__seo/empty { internal; return 200 ""; }` answers with an empty body. A 4xx/5xx from the backend (JSON
body included), a refused connection (502) and a read timeout (504) all become a 200 with an empty body, so the include
inserts nothing, the page keeps its own status, and there is no `[an error occurred while processing the directive]`
(`ssi_silent_errors on`). `ssi on` is set only in the shell locations (`= /`, the route regex, `= /index.html`), never at
`server` level, so the fragment itself is not parsed as SSI.

### `stub` instead of `/__seo/empty`: does not work alone

Tried `<!--# block name="seo_empty" --><!--# endblock --><!--# include virtual="/__seo/head" stub="seo_empty" -->`
(the block must come before the include; with the block after it the stub was used even for a healthy backend) and no
`proxy_intercept_errors` / `error_page` in the fragment location. Refused and silent backends gave an empty fragment
(silent after 1.0 s), but a backend 500 with a JSON body leaked the JSON into the page (`/boom` 404, `/m/boom` 200).
So `error_page ... =200 /__seo/empty` is required; `stub` is not used.

## Silent listener

busybox `nc -lk -p 9002` (without `-e`) does not work: `-k` is persistent only together with `-e`; without it busybox closes
the listening socket after the first connection and later connections are refused at once (0.01 s, not a timeout). The
fallback `while :; do sleep 5 | nc -l -p 9002; done` has the same problem for a 5 s window per connection. What worked
and is used: `nc -lk -p 9002 -e /bin/sleep 86400` (each connection gets a `sleep` that never writes); the check
`backend-silent/*` measures `time_total` ≈ 1.0 s.

## Observed behaviour that differs from the plan

Check 9, `If-None-Match: *` on `/about`: nginx answers **304** with an empty body, not 200 with the fragment. The
`not_modified` filter treats `*` as matching any current representation (RFC 9110) and does not look at ETag; the SSI filter
clears `ETag` and `Last-Modified`, so ordinary conditional requests are not affected (observed on the same config:
`If-None-Match: "abc"` → 200, `If-Modified-Since: <year 2100>` → 200, responses carry neither `ETag` nor `Last-Modified`).
`etag off;` and `if_modified_since off;` in the shell locations did not change the `*` case. No variant of the plan's
layout was found that returns 200 for `*`; the check is left failing in `run.sh` (not weakened). Browsers and crawlers do not normally send
`If-None-Match: *` on GET, so the practical effect is nil; the decision (change the check and the smoke
line `If-None-Match: *` to expect 304, or add a proxy hop for the shell) is for the plan owner.

## Other results

- `location = /index.html { internal; }` gives 404 for a direct `GET /index.html`; `HEAD` gives the same codes as `GET`.
- `absolute_redirect off;` gives `Location: /` (relative) for `/artists/x`.
- A missing file in `/assets/` is a plain 404 without the shell.
- The client's `Accept: application/json` never reaches the backend (`proxy_set_header Accept "text/html";`).
- The fragment subrequest and its error handling add no more than the 1 s timeout: refused ≈ 0.01 s, silent ≈ 1.0 s.
