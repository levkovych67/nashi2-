# Pre-apply audit: seo-server-meta

Verdict: PASS
Artifacts-Hash: 313291b3e15e254f

Audited: 2026-12-19, code at `feat/seo-visuals` = `e6ed0c6` (worktree `F:/Progect/2026/bogdan/nashi2--seo-visuals`, з незакоміченою роботою візуалів); `origin/main` = `18a7b4b` · Auditors: A (claims vs code), B (change vs itself)

## Blockers

- [x] База `feat/seo-visuals` не має власних комітів: робота візуалів (`web/static/og/*.jpg`, запис `static/og/*.jpg` у `web/vite.config.ts`, `og-render.mjs`, зміни `AboutPage.tsx`/`NotFoundPage.tsx`) лише в робочому дереві, гілка від неї нічого з цього не отримає - evidence: `git log fix/e2e-windows-fixture-name..feat/seo-visuals` порожній, обидві на `e6ed0c6`; `git status` у worktree (`??`/` M`); `git ls-remote` не має цих гілок (A, B) - fix: plan Task 0.0 (коміт візуалів за згодою користувача, потім `git worktree add -b feat/seo-server-meta`), tasks.md 0.0, design D11 (PR несе й ці коміти).

## Serious

- [x] Spring Boot 4.1.2 + Jackson 3, а не Boot 3 / `ObjectMapper` - evidence: `backend/build.gradle:3`; усі імпорти `tools.jackson.databind.json.JsonMapper`; `geo/RegionCatalog.java:40` (A) - fix: plan Tech Stack, 1.1, 1.2.
- [x] Імпорт `backend/…` у тестах web ламає Docker-збірку web - evidence: `infra/web.Dockerfile:10-12` копіює лише `contracts` і `web`; `web/tsconfig.json:17` `include: ["src", …]`; `web/package.json` `build: tsc -b && vite build` (A, B) - fix: design D4, plan 1.1/1.2/2.3, proposal Impact (тексти в `contracts/seo/`, вектори в `contracts/test-vectors/`, як `backend/build.gradle:91-104`).
- [x] Route-locations без `add_header Cache-Control "no-cache"` і `ssi_silent_errors`; D10 ставив `ssi_silent_errors` у location фрагмента - evidence: `infra/nginx/web.conf:66-75`; документація nginx `add_header` (успадкування лише без власних `add_header`) (A, B) - fix: design D10, plan Global Constraints, 3.2.
- [x] SSI-підзапит несе `Accept` клієнта; `Accept: application/json` → 406 від `produces`, тіло не в списку `error_page` - evidence: `ProblemDetailsAdvice.java:48` `extends ResponseEntityExceptionHandler`; nginx `proxy_pass_request_headers on` за замовчуванням (A, B) - fix: design D10, plan 0.1 (перевірка 8), 3.1, 3.2 (`proxy_set_header Accept "text/html"`, ширший список кодів).
- [x] `return 301 /` з `absolute_redirect on` дає абсолютний `http://` `Location` без порту - evidence: `web.conf` має лише `listen 80`, без `absolute_redirect`; `infra/DEPLOY.md` §4 (B) - fix: spec spa-route-status, design D10, plan 0.1 (перевірка 10), 3.1, 3.2.
- [x] Smoke «`/assets/nope.js` 404 без `<html`» завжди падає - evidence: стандартна сторінка 404 nginx містить `<html` (B) - fix: plan 3.1 («без `id="root"`»).
- [x] Тест текстів порівнював `DEFAULT_COPY`, а клієнт показує `overrides ?? defaults` - evidence: `web/src/core/i18n/copy.ts:70-74`, `web/src/app/providers.tsx:12`, `copy.uk.json:2` (A, B) - fix: design D4, plan 2.3.
- [x] «Непорожнє» поле опису не визначене; клієнт зараз через `??` - evidence: `web/src/pages/MusicianPage.tsx:22` (B) - fix: spec seo-page-head, plan Global Constraints, 1.2, 1.3, 2.3.
- [x] `docker run -v "$PWD/…:/etc/…"` у Git Bash: MSYS перетворює аргументи з `/` - evidence: у сесії `curl -w "/sitemap.xml"` надрукував `C:/Program Files/Git/sitemap.xml` (A) - fix: plan Verification, 0.1, 3.2 (`MSYS_NO_PATHCONV=1`).

## Minor / docs

- Обґрунтування D5 хибне: React 19 вставляє свій `<title>` перед серверним - `react-dom-client.development.js:23063-23068`; проба `scratchpad/react-title/probe.cjs` - fixed in design D5.
- Таймаут фрагмента фактично до 4 с; healthcheck web `timeout: 3s` (`infra/docker-compose.prod.yml:111-115`) - fixed in design D10, plan 3.2 (1 с + 1 с).
- Прототип 0.1 не повторював розкладку 3.2; неіснуючий upstream не дає nginx стартувати - fixed in plan 0.1.
- Seed smoke без `name`, `pin`, `origin.region`, `version` - `MusicianMapper.java:186-191`, `Artist.java:28` - fixed in plan 3.1.
- Місце в JSON-LD можливе лише з піном - `MusicianMapper.java:186-189` - fixed in spec seo-page-head.
- `SitemapControllerIT` без очищення; `version()` + `xml()` — два запити - fixed in plan 1.5.
- Повнороутерні тести без названих моків - прецедент `web/src/pages/MapPage.test.tsx:14-54` - fixed in plan 2.2, 2.3.
- Пряме `/index.html` дає стандартну 404 nginx, не оболонку - fixed in spec spa-route-status.
- `/og/` дає 403 (як `/assets/`, `/geo/`) - accepted as a named deviation (design.md Audit findings).
- 404 без `Cache-Control` (`add_header` без `always`) - accepted as a named deviation.
- `RouteError` без власного `<title>` - accepted as a named deviation.
- Застарілі номери рядків у grilling «Facts» (`MusicianQueryService.java:64-67`, `ContractConformanceIT.java:43-48`, `MapService.java:120-137`, `MusicianPage.tsx:28-29`) - fixed in grilling.md.
- Proposal: «наявний репозиторій артистів», неповний Impact - fixed in proposal.md.
- Залишок «og-default» у Migration Plan - fixed in design.md.
- Рядок `.gitignore` для `.work/` лише в старому checkout - fixed in plan 0.1.
- Автодеплой лише при `DEPLOY_ENABLED == 'true'` (`.github/workflows/deploy.yml:57`); кеші прев'ю месенджерів - fixed in design D11.

## Re-audit after perspective review (2026-12-20)

Перевірено заново лише твердження, які додали виправлення рев'ю, у `feat/seo-visuals` = `e6ed0c6`:

- `ConditionalGet.respond` не ставить `Content-Type` - `backend/src/main/java/com/nashi/api/ConditionalGet.java:20-25` - підтверджено.
- `Origin` має поле `center`, не `point` - `backend/src/main/java/com/nashi/artist/Origin.java:7-8` - підтверджено.
- `/api/v2/musicians` без фільтрів рахує всіх `PUBLISHED` (`totalItems`) - `MusicianQueryService.java:37-44`, `contracts/openapi.yaml:1297` - підтверджено.
- `NASHI_SITE_BASE_URL` локального стеку — `http://localhost:${NASHI_WEB_PORT:-4175}` - `infra/docker-compose.yml:79` - підтверджено (план спершу мав `5173` з `application-local.properties`; виправлено).
- Healthcheck web — `wget … http://127.0.0.1/`, `timeout: 3s` - `infra/docker-compose.prod.yml:111-115`; `deploy.sh:17` — `up -d --wait`, тож червоний healthcheck зупиняє деплой - підтверджено.
- `check-bundle.mjs` — експортовані чисті функції + `main()` над `dist/`, тест `check-bundle.test.mjs` імпортує їх - `web/scripts/check-bundle.mjs:84-150` - підтверджено; CI запускає `check:bundle` після збірки.
- `Providers` у `web/src/app/providers.tsx:27` - підтверджено. `MusicianPage` вже бере `t('app.name')` для title - `web/src/pages/MusicianPage.tsx:28` - підтверджено.
- Не перевірено (Docker не запущений): що `docker compose pause` лишає з'єднання прийнятими (нижня межа 0.9 с у скрипті це доведе або завалить); що busybox у `nginx:1.27-alpine` має `nc -k` (у плані запасний цикл); що Spring з явним `Content-Type` у `ResponseEntity` пропускає узгодження за `Accept` (доводить IT з `Accept: text/html` у 1.5).

## Re-audit after prototype 0.1 (2026-12-20)

Прототип на `nginx:1.27-alpine` (1.27.5), коміт `420b696`: `$request_uri` у підзапиті оригінальний (`proxy_set_header X-Seo-Path $request_uri;` у `location = /__seo/head`); `/xyz` 404 з фрагментом; `/index.html` 404; відмова й мовчання бекенда — 200/404 без фрагмента, мовчання ≈ 1.0 с; тіло 500 не потрапляє в сторінку лише з `error_page … =200 /__seo/empty` (`stub` пропускає тіло); HEAD — ті самі коди; `Accept` клієнта не доходить; 301 з відносним `Location`. Розбіжності з планом: `If-None-Match: *` → 304 (план чекав 200) і рецепт мовчазного слухача — план 0.1, 3.1, 3.2 виправлено (ledger R3–R5).

## Auditor disagreements

- B: «React 19 бере серверний `<title data-seo>` собі, а після видалення вузла handover-ом навігація падає на `parentNode.removeChild`» (Blocker). A: «React вставляє свій `<title>` перед серверним; повторний рендер після видалення `[data-seo]` проходить». Розв'язано пробою на react-dom 19.2.9 (`createRoot`, як у `web/src/main.tsx`): `titles: ['<title>Client title</title>', '<title data-seo="">Server title</title>'] document.title = Client title`, `re-render OK`. Код, на який посилався B (`react-dom-client.development.js:14647-14670`), — шлях гідрації, а застосунок не гідрує. Прийнято позицію A; знахідка B знижена до Minor (хибне обґрунтування D5).

## What I did NOT verify

- Усе, що потребує живого nginx (Docker Desktop не запущений): `$request_uri` у SSI-підзапиті після `try_files`/`error_page`; `error_page … =200` з `proxy_intercept_errors` у підзапиті; яка location визначає `ssi_silent_errors`; `HEAD` через SSI; 406-шлях; `absolute_redirect`; `If-None-Match: *` на оболонці; чи nginx відповідає 400 на `/m/%zz` до location. Перевіряє прототип 0.1 (13 перевірок) до будь-якого коду nginx.
- `docker run -v` у Git Bash з `MSYS_NO_PATHCONV=1` — не запускалось.
- Що `vite-plugin-static-copy` з `dest: '.'` кладе `robots.txt` у `dist/robots.txt` — перевіряє Verify 2.1.
- Що всі опубліковані slug на проді відповідають `^[a-z0-9-]{1,200}$`: потрібен доступ до прод-Mongo (`db.artists.countDocuments({status:'PUBLISHED', slug:{$not:/^[a-z0-9-]{1,200}$/}})`).
- Що прод-значення `nashi.site-base-url` рівно `https://nashi.now`: лежить у секретах сервера.
- Реальний конфіг зовнішнього nginx на сервері: у репо лише опис (`infra/DEPLOY.md` §4).
- Чи `origin/main` досі `18a7b4b` (без `git fetch` під час аудиту).
- Чи Jackson 2 доступний транзитивно (не потрібно: план використовує Jackson 3).
