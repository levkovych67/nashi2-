# Ledger - change: seo-server-meta

Workspace: worktree `F:/Progect/2026/bogdan/nashi2--seo-server-meta`, branch `feat/seo-server-meta` (from `feat/seo-visuals` = `66239bb`).
Only this copy of `openspec/` is live from here on.

Task 0.0: complete (commit 66239bb on feat/seo-visuals, user consent 2026-12-20 «ок давай провіримо»; worktree + `npm ci` done)
Task 0.1: step 1 done by controller (commit b552506 `chore(openspec): add the seo-server-meta change`, `.gitignore` line)

## Pre-flight scan

| Pair / task | Shared file or interface | Producer says | Consumer says | Agree? |
|---|---|---|---|---|
| 0.0 → 2.1, 3.1 | `web/static/og/*.jpg`, `static/og/*.jpg` target in `vite.config.ts` | committed in 66239bb | 2.1 adds only robots target; smoke fetches og | yes |
| 0.1 → 3.2 | `prototypes/ssi/default.conf`, README URI variant | location blocks + chosen variant | 3.2 copies blocks verbatim | yes |
| 1.1 → 1.3 | `SeoTexts.title/description/imageAlt`, keys home/about/suggest/notFound, og-* | 1.1 | 1.3 | yes |
| 1.1 → 2.3 | `contracts/seo/pages.uk.json` format; `about` holds the full `about.intro` | 1.1 | 2.3 seoCopy compares `seo.*` and `about.intro` with it | yes |
| 1.2 → 1.3 | `SeoHead` record, `Descriptions.shorten/present` | 1.2 | 1.3 | yes |
| 1.2 → 2.3 | `contracts/test-vectors/shorten-description.json` incl. `expected: null` for `"\u00A0\u00A0"` | Java returns `null` for blank | 2.3 signature `shortenDescription(text: string): string` | **no** → Ruling R1 |
| 1.3, 1.2 → 1.4 | `headFor(String)`, `render(SeoHead)`; exceptions → empty body | 1.3 maps NotFoundException itself | 1.4 catches only unexpected | yes |
| 1.5 → 3.2 | `GET /sitemap.xml` `application/xml` | 1.5 | 3.2 `location = /sitemap.xml` proxy | yes |
| 2.1 → 2.2 | `web/scripts/check-bundle.mjs` + test | `staticFileErrors` | `shellErrors` added next to it | yes (sequential) |
| 2.2 → 2.3 | `installSeoHandover(router)` | 2.2 | 2.3 navigation test | yes |
| 3.1 → 3.2 | smoke + backend-down scripts are 3.2's tests | 3.1 | 3.2 Verify | yes |
| 0.1 self | Files list copies `openspec/` and edits `.gitignore` | — | already done by controller | Ruling R2 |
| 1.4 self | `NotFoundException` is a RuntimeException | 1.3 catches it inside the service | controller never sees it | yes |
| 2.2 self | `<title>` removed from `index.html` before 2.3 adds `PageHead` | pages untitled between 2.2 and 2.3 | transient on the branch only | yes |
| 3.1 self | seed `mongosh nashi_v2` | DB name `nashi_v2` (`application-*.properties`) | — | yes |
| rubric | 0.1 is an exploratory prototype in the change dir | plan mandates it | rubric: verify real implementation | fine: 3.2 is verified independently by smoke |

Ruling R1: `shortenDescription(text: string): string | null` (null for empty/whitespace-only input, like Java `Descriptions.shorten`) — the shared vectors contain `expected: null` and both languages must pass them all — if wrong, one extra null check in `PageHead` callers.
Ruling R2: Task 0.1 implementer skips copying `openspec/` and the `.gitignore` line (done in b552506) and works only on `prototypes/ssi/` — if wrong, nothing: the files are in the branch.

Ruling R3: `If-None-Match: *` on the SSI shell returns 304 in nginx 1.27.5 and stays so; check 9 and the 3.1 smoke use `If-None-Match: "abc"` and `If-Modified-Since` (→ 200 with fragment) instead — RFC 9110 `*` guards writes, GET clients send concrete validators, and SSI strips ETag/Last-Modified so those get 200 — if wrong, a client sending `*` gets an empty 304 for a page it already holds.
Ruling R4: silent-backend recipe is `nc -lk -p 9002 -e /bin/sleep 86400` (prototype finding; plan 0.1 corrected).
Ruling R5: no `stub`; `error_page … =200 /__seo/empty` is required (prototype: `stub` leaked the 500 body); plan 3.2 corrected.
Task 0.1: fix round 1/5 (check 9 per R3; commit 420b696 is the base)
Task 0.1: review ⚠️ resolved — gzip+SSI and Cyrillic fragment bytes untested by the prototype: added to plan 3.1 smoke (`curl --compressed` on `/about`, `/xyz` with exact Cyrillic titles).
Task 0.1: minor (deferred): run.sh curl without --max-time; README states the untested loopback-hop idea as if known; check 10 covers only /artists/x (3.1 smoke covers /submit, /artistsx); `*`→304 not asserted; docker exec relies on caller's MSYS_NO_PATHCONV.
Task 0.1: complete (commits 420b696..e4afd87, review clean)
Task 1.1: concern — `MapDataBudgetIT.startPayloadWithin300KbFor20000Pins` fails locally: `names-uk.txt` is LF in the index, CRLF in this checkout (`core.autocrlf=true`, no `.gitattributes`), the test splits on `\n`; neither file is touched by this branch — environmental on Windows, CI (Linux) unaffected. Not fixed here (out of scope).
Task 1.1: fix round 1/5 (implementer invented `notFound.description`; spec says not-found uses the home description — removal requested; base 31363c4)
Task 1.1: minor (deferred): startup validation of required page keys is shallow; no test for missing/broken resource; no `doFirst` existence check for `contracts/seo` in build.gradle; three alt asserts in one test.
Task 1.1: complete (commits 31363c4..ee9957a, review clean)
Ruling R6: dangling high surrogate is dropped right after the 159 cut, BEFORE stripping trailing whitespace/punctuation (`"a"×157 + "," + "🎸" + "b"×10` → `"a"×157 + "…"`); plan Global Constraints reordered and a vector added — the cut must be valid text before cleanup, and Java/TS must agree — if wrong, a stray comma before `…` in rare emoji-at-cut cases.
Ruling R7: the renderer replaces `\r`/`\n` inside values with a space so each fragment tag stays on one line with `data-seo`; `shorten` itself is unchanged — if wrong, crawlers see a space where the text had a line break (they collapse it anyway).
Ruling R8: with `ogImage == null` the renderer also drops `twitter:card` (summary_large_image needs an image); 1.3 always supplies an image — if wrong, nothing observable.
Task 1.2: fix round 1/5 (R6 order + vector, R7 newlines; base f3669b3)
Task 1.2: review ⚠️ resolved — Cyrillic literals: Java 21 toolchain (JEP 400 default UTF-8), no `options.encoding` needed; null `title`/`description` → NPE in `render`: 1.3 dispatch requires both non-null (an NPE would still yield the empty fragment per 1.4).
Task 1.2: minor (deferred): `TRAILING` repeats the whitespace set instead of composing from `WHITESPACE`; no vector for a cut that leaves only separators (returns "…"); no vector for a high surrogate just before the space cut; fix-round tests not run red first; `SeoHead` lacks a non-null note for title/description.
Task 1.2: complete (commits f3669b3..264c52f, review clean)
Ruling R9: JSON-LD omits the place when `origin.placeName` is null (a nameless Place adds nothing); null `siteBaseUrl` fails at startup (every profile sets it) — if wrong, a musician with a pin but no place name loses `foundingLocation`/`birthPlace`.
Task 1.3: review ⚠️ resolved — `sameAs` = all `links[].url` per spec seo-page-head:93; `images[0].url` is absolute (`S3FileStorage.publicUrl` = `publicBaseUrl + "/" + key`); other-exception propagation is caught by 1.4's controller.
Task 1.3: minor (deferred): no test for `origin != null` with `placeName == null` (R9) nor for null/empty `images[0].url`; repeated og-default triplet in positional `SeoHead` calls; bare NPE for null siteBaseUrl; long `default ->` line; `home()` builds `siteBaseUrl + "/"` twice.
Task 1.3: complete (commit 9d8a1d0, review clean)
Ruling R10: the user (2026-12-25) chose to push the work straight to `main` (production deploy) instead of a PR; the Global Constraint «нічого не пушити в main» is overridden by that decision — only tasks invisible to production or harmless without nginx (1.3–1.5, 2.1) go out now — if wrong, `robots.txt` names `/sitemap.xml` that nginx still serves as the SPA shell until 3.2.
Task 1.4: review ⚠️ resolved — no security filter touches `/internal/**`; current `infra/nginx/web.conf` proxies only `/api/` to the backend, so `/internal/seo/head` is unreachable from outside until 3.2, and 3.2 must proxy only `location = /__seo/head` (with `Accept "text/html"`, else `produces` gives 406) — carried to 3.2 review.
Task 1.4: minor (deferred): WARN log not asserted; exception path not covered through real MVC (content type of empty body); no unit call with null path; raw header value logged; FQN `StandardCharsets` in IT.
Task 1.4: complete (commit f8ae731, review clean)
Ruling R11: the sitemap lists every `PUBLISHED` slug without re-checking `^[a-z0-9-]{1,200}$` — spec seo-crawl-files says «кожного музиканта зі статусом PUBLISHED», and every write path allocates slugs through `SlugAllocator`/`SlugGenerator` (transliterated `[a-z0-9-]`, ≤ 80) — if wrong, a legacy non-conforming slug appears in the sitemap while its page answers not-found/noindex.
Task 1.5: minor (deferred): UTC test value not near midnight; `escape` untested; `Cache-Control` not asserted; 304 carries `Content-Type`; XML built eagerly for 304; ETag ignores template shape.
Task 1.5: complete (commit 94cda3c, review clean)
Task 2.1: review ⚠️ resolved — current `infra/nginx/web.conf` `location /` does `try_files $uri /index.html`, so `/robots.txt` is served as a file with `text/plain` from `mime.types` even before 3.2; og JPGs were present in `dist/og/` after the implementer's build.
Task 2.1: minor (deferred): `staticFileErrors` adds to the mixed `check-bundle.mjs` (plan-mandated); no `.gitattributes` eol rule for `*.txt` (local Windows build may copy CRLF); existence-only check in `check:bundle`.
Task 2.1: complete (commit 6c81d76, review clean)
Verification before push (2026-12-25, partial — tasks 1.3–2.1): contracts 80 pass; web typecheck clean; test:scripts 24/24; deploy.test.sh all passed; web build OK; check:bundle `bundle budgets OK`; backend 1226 tests, 1 failed = known `MapDataBudgetIT` CRLF (Windows only); `npm test -w web` 831 pass / 2 fail, both in untouched `web/src/ui/suggest` (SuggestWindow `suggest-choice` flaky, not reproduced on rerun; ProfileFlow «the portrait uploads as soon as it is picked» timing race, the mock upload finishes before `uploading` is observed — red on every local rerun).
Ruling R12: the whole-branch final review waits until the last task (3.2) — what goes to `main` now is backend endpoints nginx does not route yet plus `robots.txt`, each reviewed clean; CI's `needs: [backend, web]` blocks the deploy if the Linux run is red — if wrong, an issue only a cross-task review sees ships earlier.
Task 2.2: review ⚠️ resolved — two `<title>` before the first navigation is design D5 (React 19 inserts its `<title>` before `head > title`, so `document.title` follows the client; the server one goes on the first pathname change); fragment substitution through nginx is checked by the 3.1 smoke.
Task 2.2: minor (deferred): exported `/g` regex `SEO_HEAD_DIRECTIVE`; unanchored `/<title/i`; `unsubscribe` referenced before assignment if a router emitted synchronously; memory routers not disposed in tests; fake-router comment describes intent not payload; HMR double install harmless.
Task 2.2: complete (commit deaa9a9, review clean)
Ruling R13: `shortenDescription` lives in its own `web/src/ui/layout/shortenDescription.ts` next to `PageHead.tsx` (plan lists only PageHead under Create but a separate test file and "one constant next to shortenDescription") — keeps the component file component-only — if wrong, one extra file to merge.
Task 2.3: review ⚠️ resolved — guard-before-strip order: `plan.md:28` (after R6) has the guard first like both implementations; only the scratch `.work/global-constraints.md` copy predates R6; «Наші» tab title while a musician loads is plan-mandated and the server `data-seo` tags stay for crawlers until the first pathname change (D5); the two red suggest tests import nothing this task touched.
Task 2.3: minor (deferred): double blank line and `vi.restoreAllMocks` next to `vi.mock` in PageHead.test; import order in SuggestPage/MapPage; two `PageHead` branches in MusicianPage; `RouteError` has no `PageHead` (outside the five pages).
Task 2.3: complete (commit 0b228df, review clean)
Ruling R14: `seo-smoke-seed.sh` also sets `likesCount: NumberLong(0)` (not in the plan's field list) — `Artist.likesCount` is a primitive `long` and `GET /api/v2/musicians` answers 500 without it — if wrong, one extra field on a local-only seed document.
Ruling R15: review-3.1 minors #1 (`Accept: application/json` check passes without any fragment) and #2 (`--compressed` checks never assert `Content-Encoding: gzip`) are raised to Important — #2 is the coverage the 0.1 review ⚠️ (gzip+SSI, Cyrillic bytes) was resolved against, and #1 can never fail — if wrong, one extra fix round on a test script.
Task 3.1: fix round 1/5 (#1, #2 from review; base 71ce2e7)
Task 3.1: fix round 1/5 (#1, #2 addressed, 0 open; commit 463b8a9; scoped re-review done by the controller on the 4-line diff: both `--compressed` checks assert `Content-Encoding` = `gzip`, JSON-Accept check asserts `data-seo`)
Task 3.1: minor (deferred): down-check has no localhost guard; `restore` hides its own failures; musicians-API failure reported as «no published musician»; GNU-only `sed`; `head_of` range matches `<header`; seed resets `publishedAt`/`updatedAt` each run; exact sitemap count can flake if an artist is published mid-run.
Task 3.1: complete (commits 71ce2e7..463b8a9, review clean)
Ruling R16: server-level `if ($request_uri ~ ^/+__seo/) { return 404; }` added to `web.conf` (not in the prototype) — a direct client request to the `internal` `/__seo/head` got its 404 rewritten to 200 by that location's own `error_page … =200 /__seo/empty`, while spec spa-route-status and the smoke require 404; in an SSI subrequest `$request_uri` is the page's URI, so the fragment still works; `if` with only `return` at server level is the safe nginx pattern — if wrong, a direct `/__seo/…` request is blocked that nobody legitimately sends.
Ruling R17: the dev `web` service has no healthcheck and the plan keeps `infra/docker-compose.yml` unchanged, so «web healthy» in Verify reads as «Up» plus the prod healthcheck command (`wget http://127.0.0.1/about`) run inside the web container (exit 0, 0.06 s) — if wrong, the prod healthcheck path is untested by compose locally.
Task 3.2: review ⚠️ resolved by controller runs — `seo smoke: 61 checks passed` (exit 0), `backend-down: 4 checks passed` (stopped ~1.0 s), `nginx -t` ok, `/og/` → 404 (not 403).
Task 3.2: minor (deferred): 404 shell has no `Cache-Control: no-cache` (`add_header` without `always`, plan-mandated text); `/%5F_seo/head` normalises past the raw-URI guard → 200 empty body (confirmed, cosmetic, nothing leaks); client `If-None-Match`/`Range` reach the fragment backend (304 → empty fragment, R3); `/__seo/x` 404 has no shell body.
Task 3.2: complete (commit b47d212, review clean)
Final verification (2026-12-25, HEAD after 3.2): contracts 80 pass; typecheck clean; test:scripts 25/25; deploy.test.sh all passed; build + check:bundle `bundle budgets OK`; healthcheck grep 1; `nginx -t` ok; `docker build -f infra/web.Dockerfile .` exit 0; seo-smoke `61 checks passed`; backend-down `4 checks passed`; backend 1226 tests, 1 failed = known `MapDataBudgetIT` CRLF; web 3 red in untouched dirs (`useMapController` deep link green alone, `SuggestWindow` flaky, `ProfileFlow` portrait timing race); e2e not run (plan: no signal on this machine).
Final review: Ready to archive — Yes, after the post-deploy prod smoke is green; no Critical/Important. Minors (can stay): 404 shell without Cache-Control; conditional headers reach the fragment backend; «Наші» loading title on a direct musician visit; `//about` gets the not-found fragment; possible null in `sameAs` if a link has no url; e2e/a11y not run. `seo-backend-down-check.sh` must never run on the prod server.
Post-push CI failure (run 51820359176, `1cba597`): `npm test -w web` red on Node 24 — three real-router navigation tests (jsdom `AbortSignal` rejected by undici `Request`); deploy did not run, production stayed on `1eb7841`. Fix `e5d57ef` (vitest environment keeps the native AbortController/AbortSignal); controller run on Node 24: 882/883, the one red = local `ProfileFlow` portrait race (green in CI on Linux). Incident INC-20261225-1.
