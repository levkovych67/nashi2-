# SEO server meta Implementation Plan

> Executed by the lcd-spec skill, stage 6: one implementer subagent per task, a task
> review after each, a whole-branch review at the end. Progress lives in tasks.md and
> ledger.md, not here.

**Goal:** пошуковики й месенджери отримують у першому HTML кожної сторінки title, description, canonical, OG, robots і
JSON-LD; `robots.txt` і `sitemap.xml` — справжні файли; шляхи поза маршрутами SPA дають 404, старі адреси V1 — 301.

**Architecture:** nginx web-контейнера через SSI вставляє в `<head>` оболонки фрагмент, який віддає внутрішній
ендпоінт бекенда `GET /internal/seo/head` (шлях сторінки в заголовку `X-Seo-Path`). Бекенд-пакет `com.nashi.seo`
перетворює шлях на модель заголовка й рендерить її в HTML; `GET /sitemap.xml` збирає опублікованих артистів. Клієнт
прибирає серверні теги `[data-seo]` після першої навігації, далі кожна сторінка ставить свій `<title>` через React 19.

**Tech Stack:** Spring Boot 4.1.2 / Java 21, Jackson 3 (`tools.jackson.databind.json.JsonMapper`; Gradle, JUnit 5, Testcontainers через `MongoIT`), React 19 + React Router 7
+ Vite (Vitest, Testing Library), nginx 1.27-alpine (SSI), bash + curl для smoke.

**Spec:** proposal.md, specs/, design.md, grilling.md in this change

## Global Constraints

- Робоча гілка `feat/seo-server-meta` від `feat/seo-visuals` ПІСЛЯ того, як роботу візуалів закомічено (Task 0.0); `feat/seo-visuals` стоїть на `fix/e2e-windows-fixture-name`; PR на GitHub, мерджить користувач; нічого не пушити в `main`.
- Абсолютні URL: `nashi.site-base-url` (`NashiProperties.siteBaseUrl()`), у тестовому профілі `http://localhost:5173`, на проді `https://nashi.now`.
- Атрибут `data-seo` на кожному тезі фрагмента.
- Тексти: `/` — «Наші — карта українських митців» / «Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші.»; `/about` — «Про проєкт — Наші» / `about.intro`, обрізаний до 160; `/suggest` — «Запропонувати митця — Наші» / «Додайте митця до карти України.»; «не знайдено» — «Сторінку не знайдено — Наші».
- Пробіли: «пробільний символ» для trim, «непорожнього» й кінцевого прибирання — рівно набір `[ \t\n\r\u00A0]` (у Java не `strip()`/`isBlank()`, у TS не `trim()`, а явний регекс з цим набором, однаковий в обох мовах); «пробіл для розриву» при обрізанні — лише U+0020.
- Title музиканта: `{name} — Наші`; description: перше непорожнє (не `null` і не порожнє після trim за набором вище) з `summary`, `description`, `tagline`, інакше description головної.
- Обрізання опису: спершу trim за набором вище; довжина ≤ 160 символів (кодових одиниць UTF-16, як `String.length()` і JS `length`) — без змін; якщо довший — узяти перші 159, обрізати до останнього U+0020 в них, а якщо його немає — лишити 159; одразу після цього не розрізати сурогатну пару (якщо остання одиниця — старша половина пари, відкинути її); потім прибрати кінцеві пробільні символи (набір вище) й розділові знаки `,;:.-–—`; додати `…`. Спільні приклади — `contracts/test-vectors/shorten-description.json` (прецедент `contracts/test-vectors/`, `TestVectors.java`), їх перевіряють і Java, і TS.
- Slug: `^[a-z0-9-]{1,200}$`; інакше «не знайдено» без звернення до бази.
- `og:image`: `/og/og-default.jpg` (головна, «не знайдено», музикант без фото), `/og/og-about.jpg`, `/og/og-suggest.jpg`, фото — `images[0].url`; для брендових ще `og:image:width` `1200`, `og:image:height` `630`, `og:image:alt`.
- `og:site_name` «Наші», `og:locale` `uk_UA`, `og:type` `website`, `twitter:card` `summary_large_image`.
- `noindex` для `/suggest` і «не знайдено»; у «не знайдено» немає canonical, `og:url`, JSON-LD.
- JSON-LD: `MusicGroup` для `BAND`, `Person` для `PERSON`, `WebSite` для `/`; `<` у JSON-LD як `\u003c`.
- Canonical: без query, без кінцевого слеша; головна — `<site-base-url>/`.
- nginx: фрагмент — `proxy_connect_timeout 1s`, `proxy_read_timeout 1s`, `proxy_set_header Accept "text/html"`, `proxy_set_header Accept-Encoding ""`, `proxy_intercept_errors on` + `error_page` на порожній фрагмент; кожна location оболонки — `ssi on; ssi_silent_errors on; add_header Cache-Control "no-cache";`; `absolute_redirect off;` на рівні `server`; кеш-заголовки `/assets/`, `/geo/` — без змін.
- Тексти сторінок — `contracts/seo/pages.uk.json`; бекенд отримує копію через `processResources` (як `contracts/geo/regions-meta.json`, `backend/build.gradle:91-99`), web імпортує з `contracts/`.
- Docker-команди в Git Bash — з префіксом `MSYS_NO_PATHCONV=1`, а шлях хоста для `-v` — `"$(pwd -W)/…"` (`F:/…`, не `/f/…`); Docker Desktop має бути запущений (і для IT бекенда).
- Помилка бекенда при побудові фрагмента (будь-який виняток, крім відсутнього музиканта) дає порожній фрагмент, а не «не знайдено»: існуюча сторінка ніколи не отримує `noindex` через збій.
- Healthcheck web у `infra/docker-compose.prod.yml` перевіряє `http://127.0.0.1/about` (рішення користувача 2026-12-20): зламана regex-location маршрутів валить healthcheck, і `deploy.sh` відкочує реліз.
- Smoke-скрипти: тіло відповіді спершу в змінну або файл, потім `grep` (без `curl | grep -q` під `pipefail`); `\r` із заголовків прибирається; `check` не обриває скрипт; `trap` прибирає тимчасові файли й контейнери; без `jq` (у Git Bash його немає) — `grep -o`.
- Маршрути SPA (200): `/`, `/about`, `/suggest`, `/m/<сегмент>`, кожен з необов'язковим `/` в кінці. V1 (301): `/artists*`, `/events*`, `/news*`, `/radio*` → `/`; `/submit*` → `/suggest`, по межі сегмента.
- Sitemap: `/`, `/about`, усі `PUBLISHED`; `lastmod` `YYYY-MM-DD` (UTC) з `updatedAt`, без нього — без `lastmod`; ETag через `ConditionalGet`.
- Ендпоінти бекенда поза `/api/v2`, `@Hidden` для springdoc, не в `contracts/openapi.yaml`.
- Коміти: Conventional Commits англійською, 1–2 речення тіла, без трейлерів.
- Каталог зміни `openspec/` в базовій гілці відсутній (він лише в основному checkout, неакомічений): першим кроком задачі 0.1 його копіюють у робочу гілку й комітять (`chore(openspec): add the seo-server-meta change`). Після цього живою є лише копія в worktree `F:/Progect/2026/bogdan/nashi2--seo-server-meta`: tasks.md, ledger.md і брифи задач пишуться й читаються тільки там; копію в основному checkout більше не правлять.
- Команди `npx vitest …` виконуються з `web/`: у Verify вони записані як `cd web && npx vitest run …`.

## Verification

- `cd backend && ./gradlew test --no-daemon` (потрібен запущений Docker для Testcontainers)
- `npm test -w contracts`
- `npm run typecheck -w web`
- `npm test -w web`
- `npm run test:scripts -w web`
- `bash infra/scripts/deploy.test.sh`
- `npm run build -w web && npm run check:bundle -w web`
- `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/infra/nginx/web.conf:/etc/nginx/conf.d/default.conf:ro" --add-host backend:127.0.0.1 nginx:1.27-alpine nginx -t`
- `docker build -f infra/web.Dockerfile .` (збірка web без `backend/` у контексті образу)
- `infra/scripts/local-up.sh --with-web && bash infra/scripts/seo-smoke-seed.sh && SEO_SITE_BASE=http://localhost:4175 bash infra/scripts/seo-smoke.sh http://127.0.0.1:4175` (`SEO_SITE_BASE` — `NASHI_SITE_BASE_URL` бекенда локального стеку, `infra/docker-compose.yml:79`)
- `bash infra/scripts/seo-backend-down-check.sh http://127.0.0.1:4175` (сценарії «бекенд мовчить» і «бекенд зупинений»)
- `npm run e2e -w web` — на цій машині не дає сигналу (Linux-базові скриншоти, WebGL-карта в headless Chrome); запускати, але червоне e2e не блокує, якщо ті самі тести червоні й на базовій гілці. `a11y.spec.ts` ловить сторінку без `<title>` — його результат дивитися окремо.
- Після мерджу й деплою: `SEO_SITE_BASE=https://nashi.now bash infra/scripts/seo-smoke.sh https://nashi.now`

## Review Focus

1. Query-рядок клієнта з `&`, `#` або `%` у `X-Seo-Path` (`/about?a=1&b=<x>`): бекенд не падає й будує правильний canonical. Тест у 1.3.
2. Опис музиканта з емодзі на межі 160 символів не розрізає сурогатну пару. Тест у 1.2.
3. На `/suggest` рендеряться і `MapPage`, і `SuggestPage` (дочірній маршрут): у `<head>` має лишитися один `<title>` — від `SuggestPage`. Тест у 2.3.
4. `HEAD /m/<slug>` і `HEAD /xyz` через nginx повертають ті самі коди, що й `GET`. Перевірка в smoke 3.1.
5. Slug у відсотковому кодуванні кирилицею (`/m/%D0%BE%D0%BA%D0%B5%D0%B0%D0%BD`) або з битим кодуванням (`/m/%zz`, `/a%`) — фрагмент «не знайдено» без запиту в базу й без винятку. Тест у 1.3.

## File Structure

- `contracts/seo/pages.uk.json` — тексти статичних сторінок і «не знайдено», alt брендових картинок (бекенд — через `processResources`, web — імпортом).
- `backend/build.gradle` — копіювання `contracts/seo/pages.uk.json` у ресурси бекенда.
- `backend/src/main/java/com/nashi/seo/SeoTexts.java` — читає `pages.uk.json` при старті, віддає тексти за ключем.
- `backend/src/main/java/com/nashi/seo/SeoHead.java` — record моделі заголовка (title, description, canonical, robots, og-поля, JSON-LD).
- `backend/src/main/java/com/nashi/seo/SeoHeadRenderer.java` — `SeoHead` → HTML-фрагмент з екрануванням.
- `backend/src/main/java/com/nashi/seo/Descriptions.java` — обрізання опису до 160 символів.
- `backend/src/main/java/com/nashi/seo/SeoHeadService.java` — шлях → `SeoHead` (маршрути, canonical, музикант, картинки, JSON-LD).
- `backend/src/main/java/com/nashi/seo/SeoHeadController.java` — `GET /internal/seo/head`.
- `backend/src/main/java/com/nashi/seo/SitemapService.java` — проєкція опублікованих артистів, XML і версія ETag.
- `backend/src/main/java/com/nashi/seo/SitemapController.java` — `GET /sitemap.xml`.
- `web/static/robots.txt` — robots.
- `web/vite.config.ts` — копіювання `static/robots.txt` у корінь збірки.
- `web/index.html` — без `<title>`, з SSI-директивою.
- `web/src/app/seoHandover.ts` — прибирання `[data-seo]` після першої навігації.
- `web/src/app/App.tsx` — підключення `seoHandover` до роутера.
- `web/src/ui/layout/PageHead.tsx` — компонент `<title>` + `meta description` (+ `robots`) для сторінок.
- `web/src/core/i18n/defaults.uk.ts` — ключі `seo.*`.
- `web/src/pages/{MapPage,AboutPage,SuggestPage,NotFoundPage,MusicianPage}.tsx` — свій `PageHead`.
- `infra/nginx/web.conf` — SSI, маршрути, 404, 301, внутрішній фрагмент, `sitemap.xml`.
- `infra/scripts/seo-smoke.sh` — curl-перевірки поведінки через nginx.
- `infra/scripts/seo-smoke-seed.sh` — один опублікований артист у локальному Mongo для smoke (лише локальний стек).
- `infra/scripts/seo-backend-down-check.sh` — сторінки без фрагмента й з тим самим кодом, коли бекенд мовчить або зупинений (лише локальний стек).
- `infra/docker-compose.prod.yml` — healthcheck web на `/about`.
- `web/scripts/check-bundle.mjs`, `web/scripts/check-bundle.test.mjs` — перевірки збірки: `robots.txt`, `og/*.jpg`, SSI-директива, немає `<title`.
- `contracts/test-vectors/shorten-description.json` — спільні приклади обрізання опису для Java і TS.

---

### Task 0.0: Закомітити роботу візуалів і відгалузити робочу гілку

**Files:**
- Modify (коміт на `feat/seo-visuals`, лише за згодою користувача): усе, що `git status` показує в worktree `F:/Progect/2026/bogdan/nashi2--seo-visuals`

**Interfaces:**
- Consumes: незакомічена робота візуалів (`web/static/og/*.jpg`, `web/scripts/og-render.mjs`, запис `static/og/*.jpg` у `web/vite.config.ts`, зміни `AboutPage.tsx`, `NotFoundPage.tsx`, css, `docs/assets/`, `docs/seo-visuals*.md`)
- Produces: гілка `feat/seo-server-meta`, відгалужена від закоміченого `feat/seo-visuals`
- Integration points: 2.1 і smoke 3.1 спираються на `web/static/og/*.jpg` і запис у `vite.config.ts`

**Behavior:**
Користувач погоджує коміт візуалів. Після коміту `git -C <worktree візуалів> status --short` порожній, `git log feat/seo-visuals -1 -- web/static/og` показує коміт. Нова гілка створюється в окремому worktree.

**Boundaries:**
Без змін вмісту візуалів; лише коміт і нова гілка.

**Verify:**
- `git -C F:/Progect/2026/bogdan/nashi2--seo-visuals status --short | wc -l` - expected: `0`
- `git log feat/seo-visuals -1 --format=%s -- web/static/og` - expected: непорожній рядок

**Step 1: Write the failing test in the working branch**

Перевірка — дві команди Verify.

**Step 2: Run it and watch it fail**

Run: `git -C F:/Progect/2026/bogdan/nashi2--seo-visuals status --short | wc -l` - expected: FAIL (не `0`)

**Step 3: Implement in the working branch**

Після згоди користувача — коміт візуалів (Conventional Commits, англійською), потім `git worktree add -b feat/seo-server-meta ../nashi2--seo-server-meta feat/seo-visuals` і `npm ci` у новому worktree.

**Step 4: Run it and watch it pass**

Run: обидві команди Verify - expected: PASS

**Step 5: Commit**

`git commit -m "feat(web): share previews, the About hero and the 404 illustration"`

---

### Task 0.1: Перевірити припущення nginx SSI на живому nginx

**Files:**
- Create: `openspec/changes/seo-server-meta/prototypes/ssi/default.conf`
- Create: `openspec/changes/seo-server-meta/prototypes/ssi/html/index.html`
- Create: `openspec/changes/seo-server-meta/prototypes/ssi/README.md`
- Create: `openspec/changes/seo-server-meta/prototypes/ssi/run.sh`
- Create (копія з основного checkout `F:/Progect/2026/bogdan/nashi2-/openspec/`): увесь каталог `openspec/` у робочій гілці
- Modify: `.gitignore` (рядок `openspec/changes/**/.work/`)

**Interfaces:**
- Consumes: none
- Produces: робочий `default.conf`, з якого задача 3.2 бере блоки location цілком, і README з переможним варіантом передачі URI — дослівно `proxy_set_header X-Seo-Path $request_uri;` у `location = /__seo/head` або `set $seo_path $request_uri;` у зовнішніх location + `proxy_set_header X-Seo-Path $seo_path;` — і з тим, як фрагмент не пропускає тіло помилки бекенда; задача 3.2 копіює саме цей варіант
- Integration points: результат визначає конфіг задачі 3.2

**Behavior:**
Прототип із `nginx:1.27-alpine` з тією самою розкладкою location, що в задачі 3.2 (`location = /`, regex-location маршрутів, `location = /index.html { internal; }`, `location /` з `error_page 404 /index.html`, `/assets/`); бекенд підміняє друга `server` на іншому порту в тому ж контейнері, що віддає вміст `$http_x_seo_path` і `$http_accept`, а для шляху `/boom` — 500 з JSON-тілом. Два збійні «бекенди», кожен — окремий запуск того самого конфігу з іншим upstream: відмова — `127.0.0.1:9` (закритий порт, миттєвий `connection refused`; неіснуючий хост не дав би nginx стартувати); мовчання — слухач у тому ж контейнері, що приймає з'єднання й нічого не відповідає (`nc -lk -p 9002 -e /bin/sleep 86400` з busybox: без `-e` слухач закривається після першого з'єднання — перевірено прототипом), щоб спрацював саме `proxy_read_timeout`. Перевіряє: (1) у фрагменті для `GET /about?x=1&y=2` видно `/about?x=1&y=2`, а не `/index.html`; (2) `GET /xyz` дає 404 і тіло зі вставленим фрагментом; (3) `GET /index.html` дає 404; (4) з кожним збійним бекендом окремо: `GET /about` — 200, `GET /xyz` — 404, обидва без фрагмента (немає `data-seo`) і без `an error occurred`, `time_total` < 2.5 с; для мовчазного ще `time_total` ≥ 0.9 с (доказ, що запит дійшов до таймауту читання, а не впав одразу); (5) «бекенд», що відповідає 500 з JSON-тілом, дає сторінку без цього тіла (через `proxy_intercept_errors on` + `error_page 400 404 500 502 503 504 =200 /__seo/empty`, де `location = /__seo/empty { internal; return 200 ""; }`); (6) `HEAD` повертає ті самі коди; (7) відсутній файл у `/assets/` — 404 без `id="root"`; (8) `Accept: application/json` від клієнта не доходить до бекенда (бекенд бачить `text/html`); (9) `If-None-Match: "abc"` і `If-Modified-Since` (дата в майбутньому) на `/about` дають 200 з фрагментом, не 304 (SSI прибирає ETag і Last-Modified); `If-None-Match: *` nginx 1.27 відповідає 304 — це записано в README як відома поведінка, справжні GET-клієнти `*` не надсилають; (10) `/artists/x` дає 301 з `Location: /` (відносним). Варто спробувати й параметр `stub` директиви `include` як простішу заміну `/__seo/empty`.

**Boundaries:**
Лише прототип у директорії зміни; `infra/` не змінюється.

**Verify:**
- `MSYS_NO_PATHCONV=1 bash openspec/changes/seo-server-meta/prototypes/ssi/run.sh` - expected: 13 рядків `OK` (пункт 4 — чотири: два збійні бекенди × `/about`, `/xyz`), exit 0 (на будь-якому `FAIL` — exit 1)

**Step 1: Write the failing test in the working branch**

Скопіювати `openspec/` з основного checkout у робочу гілку й закомітити. Потім `run.sh` запускає контейнер з прототипом і робить перевірки вище, друкуючи `OK`/`FAIL` для кожної; exit 1 на будь-якому `FAIL`. Bind-mount — `"$(pwd -W)/…"`; `trap 'docker rm -f …' EXIT` прибирає контейнери прототипу навіть після збою.

**Step 2: Run it and watch it fail**

Run: `MSYS_NO_PATHCONV=1 bash openspec/changes/seo-server-meta/prototypes/ssi/run.sh` - expected: FAIL, поки `default.conf` порожній

**Step 3: Implement in the working branch**

Конфіг прототипу: `ssi on` у location оболонки, внутрішня `location = /__seo/head` з `proxy_set_header X-Seo-Path $request_uri`, `error_page 404 /index.html`, `location = /index.html { internal; }`. Якщо `$request_uri` у підзапиті не оригінальний — `set $seo_path $request_uri` у зовнішніх location і передавати `$seo_path`. Записати в README, який варіант спрацював.

**Step 4: Run it and watch it pass**

Run: `MSYS_NO_PATHCONV=1 bash openspec/changes/seo-server-meta/prototypes/ssi/run.sh` - expected: PASS (13 `OK`)

**Step 5: Commit**

`git commit -m "test(infra): prototype the nginx SSI head fragment"`

---

### Task 1.1: Тексти статичних сторінок у ресурсі бекенда

**Files:**
- Create: `contracts/seo/pages.uk.json`
- Modify: `backend/build.gradle` (блок `tasks.named('processResources')`, рядки 91-99: ще й `from('../contracts/seo') { into 'seo' }`)
- Create: `backend/src/main/java/com/nashi/seo/SeoTexts.java`
- Test: `backend/src/test/java/com/nashi/seo/SeoTextsTest.java`

**Interfaces:**
- Consumes: none
- Produces: `SeoTexts` (Spring `@Component`) з методами `String title(String page)`, `String description(String page)`, `String imageAlt(String image)`; ключі сторінок `home`, `about`, `suggest`, `notFound`; ключі картинок `og-default`, `og-about`, `og-suggest`. Формат JSON: `{"pages":{"home":{"title":"…","description":"…"},…},"imageAlt":{"og-default":"…",…}}`
- Integration points: тест web у 2.3 імпортує той самий `contracts/seo/pages.uk.json` (Docker-образ web копіює `contracts/`)

**Behavior:**
Тексти з Global Constraints. Для `about` у JSON лежить повний `about.intro` з `web/src/core/i18n/defaults.uk.ts` (рядок 220), обрізання робить 1.3. Alt: `og-default` — «Нічна карта України з бурштиновими звуковими сигналами», `og-about` — «Шари карти з пінами над звуковою хвилею», `og-suggest` — «Порожній пін із плюсом і звуковою хвилею». Відсутній ключ — `IllegalArgumentException` при виклику; битий JSON — помилка старту.

**Boundaries:**
Лише читання текстів; ні рендеру, ні маршрутів.

**Verify:**
- `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoTextsTest'`

**Step 1: Write the failing test in the working branch**

`SeoTextsTest`: `title("home")` дорівнює «Наші — карта українських митців»; `description("suggest")` — «Додайте митця до карти України.»; `title("notFound")` — «Сторінку не знайдено — Наші»; `imageAlt("og-about")` непорожній; `title("missing")` кидає `IllegalArgumentException`.

**Step 2: Run it and watch it fail**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoTextsTest'` - expected: FAIL (класу немає)

**Step 3: Implement in the working branch**

`SeoTexts` читає `classpath:seo/pages.uk.json` через `JsonMapper.builder().build()` (Jackson 3) у конструкторі, як `geo/RegionCatalog.java:40`.

**Step 4: Run it and watch it pass**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoTextsTest'` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(seo): page titles and descriptions as a backend resource"`

---

### Task 1.2: Модель заголовка, обрізання опису й рендер фрагмента

**Files:**
- Create: `backend/src/main/java/com/nashi/seo/SeoHead.java`
- Create: `backend/src/main/java/com/nashi/seo/Descriptions.java`
- Create: `backend/src/main/java/com/nashi/seo/SeoHeadRenderer.java`
- Create: `contracts/test-vectors/shorten-description.json` (у тестах бекенда — `test-vectors/shorten-description.json` через `processTestResources`, `backend/build.gradle:102-104`)
- Test: `backend/src/test/java/com/nashi/seo/DescriptionsTest.java`
- Test: `backend/src/test/java/com/nashi/seo/SeoHeadRendererTest.java`

**Interfaces:**
- Consumes: none
- Produces:
  - `record SeoHead(String title, String description, String canonical, boolean noindex, String ogUrl, String ogImage, Integer ogImageWidth, Integer ogImageHeight, String ogImageAlt, Map<String, Object> jsonLd)` — `canonical`, `ogUrl`, `ogImageWidth/Height/Alt`, `jsonLd` можуть бути `null` (тоді тег не рендериться); `ogImage == null` означає «без og-тегів узагалі».
  - `final class Descriptions { static String shorten(String text) }` — правило 160 символів.
  - `@Component SeoHeadRenderer { String render(SeoHead head) }` — HTML-фрагмент, кожен тег з `data-seo`, рядки розділені `\n`.
- Integration points: `SeoHeadService` (1.3) будує `SeoHead`; `SeoHeadController` (1.4) викликає `render`.

**Behavior:**
Рендер: `<title data-seo>`, `meta name="description"`, `meta name="robots" content="noindex"` (якщо `noindex`), `link rel="canonical"`, `og:title`, `og:description`, `og:url`, `og:type` `website`, `og:image` (+ розміри й alt, якщо задані), `og:site_name` «Наші», `og:locale` `uk_UA`, `twitter:card` `summary_large_image`, `<script type="application/ld+json" data-seo>`. Екранування `& < > " '` у текстах і атрибутах, `\r` і `\n` у значеннях замінюються пробілом (кожен тег — один рядок); JSON-LD — Jackson, потім `<` → `\u003c`. `Descriptions.shorten` — правило з Global Constraints; `null`/порожнє/лише пробільні символи (набір `[ \t\n\r\u00A0]`) → `null`. Метод `static boolean present(String s)` — не `null` і не порожнє після trim за тим самим набором; його використовує 1.3 для вибору поля опису. Набір пробільних символів — одна константа-регекс, ті самі символи, що в TS (2.3).

**Boundaries:**
Без Spring-контексту, без бази, без маршрутів.

**Verify:**
- `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.DescriptionsTest' --tests 'com.nashi.seo.SeoHeadRendererTest'`

**Step 1: Write the failing test in the working branch**

`shorten-description.json` — масив `{"input": …, "expected": …}` з виписаними руками очікуваннями: текст рівно 160 — без змін; 400 символів зі словами — обрізаний по пробілу з `…`; 200 символів без пробілів — перші 159 + `…`; кома перед точкою обрізу — прибрана; і ще (позначення `"a"×N` — N символів `a`, у JSON виписані повністю): `"a"×158 + "🎸" + "b"×10` → `"a"×158 + "…"` (старша половина пари на позиції 158 відкинута); `"a"×159` і `"a"×160` — без змін; `"a"×161` → `"a"×159 + "…"`; `"a"×159 + " " + "b"×10` → `"a"×159 + "…"` (пробіл на позиції 159 поза першими 159); `"a"×150 + "\u00A0" + "b"×20` → `"a"×150 + "\u00A0" + "b"×8 + "…"` (NBSP не місце розриву); `"a"×157 + "\u00A0 " + "c"×20` → `"a"×157 + "…"` (кінцевий NBSP прибрано); `"  \n" + "a"×160 + "\n  "` → `"a"×160` (trim до вимірювання); `"\u00A0\u00A0"` → `null`; `"a"×157 + "," + "🎸" + "b"×10` → `"a"×157 + "…"` (спершу відкинута половинка пари, потім кома). `DescriptionsTest` читає їх через `com.nashi.artist.TestVectors` або так само з classpath `test-vectors/` і проганяє всі. `SeoHeadRendererTest`: опис `</script><script>alert(1)</script>` дає рівно один `<script`, і це JSON-LD, у якому `\u003c/script>`; title з `"` і `&` екранований; `noindex = true` дає тег robots; `canonical = null` — тегу немає; `ogImageWidth = null` — немає `og:image:width`; кожен рядок фрагмента містить `data-seo`.

**Step 2: Run it and watch it fail**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.*Test'` - expected: FAIL (класів немає)

**Step 3: Implement in the working branch**

Три класи за інтерфейсами вище; `SeoHeadRenderer` серіалізує JSON-LD власним `JsonMapper` (Jackson 3).

**Step 4: Run it and watch it pass**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.*Test'` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(seo): render the head fragment with escaped text and JSON-LD"`

---

### Task 1.3: Шлях сторінки → модель заголовка

**Files:**
- Create: `backend/src/main/java/com/nashi/seo/SeoHeadService.java`
- Test: `backend/src/test/java/com/nashi/seo/SeoHeadServiceTest.java`

**Interfaces:**
- Consumes: `SeoTexts` (1.1), `SeoHead`, `Descriptions` (1.2), `MusicianQueryService.details(String slug)` (`backend/src/main/java/com/nashi/musician/MusicianQueryService.java`, кидає `com.nashi.api.NotFoundException`), `NashiProperties.siteBaseUrl()`
- Produces: `@Service SeoHeadService { SeoHead headFor(String requestUri) }`
- Integration points: `SeoHeadController` (1.4)

**Behavior:**
`requestUri` — сирий `$request_uri` (`/about/?ref=tg`, `/m/andrii-bobyr`, `/xyz`, `null`). Відрізати query і фрагмент, прибрати кінцевий слеш (крім `/`), відсотково-декодувати шлях. `/` → home + JSON-LD `WebSite` (`name` «Наші», `url`, `inLanguage` `uk`), `og:image` og-default з розмірами й alt. `/about` → about, description = `Descriptions.shorten(about-текст)`, og-about. `/suggest` → suggest, `noindex`, без canonical, але з `og:url` (`<site>/suggest`), og-suggest з розмірами й alt. `/m/<slug>`: slug проти `^[a-z0-9-]{1,200}$`, інакше not-found без виклику `details`; `details` → title `{name} — Наші`, опис за правилом, canonical з `slug` відповіді, `og:image` = `images[0].url` без розмірів або og-default з розмірами; JSON-LD `MusicGroup`/`Person` з полями зі spec `seo-page-head`; `NotFoundException` → not-found. Битий відсотковий код у шляху (`/m/%zz`, `/a%`) не кидає виняток, а дає not-found. Будь-що інше (зокрема `null`) → not-found: title notFound, description головної, `noindex`, без canonical/`og:url`/JSON-LD, og-default.

**Boundaries:**
Без HTTP-шару і без nginx. Не змінює `MusicianQueryService`.

**Verify:**
- `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoHeadServiceTest'`

**Step 1: Write the failing test in the working branch**

`SeoHeadServiceTest` з підміненим `MusicianQueryService` (Mockito) і `siteBaseUrl = https://nashi.now`: `/about/?ref=tg` → canonical `https://nashi.now/about`; `/about?a=1&b=<x>` → те саме, без винятку; `/?musician=x` → canonical `https://nashi.now/`, `WebSite`; `/suggest` → `noindex`, `canonical == null`, `ogImage` закінчується на `/og/og-suggest.jpg`; `/m/band-a` (BAND, `origin.placeName` «Львів», два посилання) → `MusicGroup`, `foundingLocation.name` «Львів», `sameAs` з двома URL; `/m/person-x` (PERSON, `origin == null`, без фото) → `Person` без `birthPlace`, `ogImage` `https://nashi.now/og/og-default.jpg` з розмірами 1200×630; `/m/%D0%BE%D0%BA` і `/m/A_B` → not-found, `details` не викликався; `details` кидає `NotFoundException` → not-found; `/m/a/b` → not-found; `null` → not-found; `/m/%zz` і `/a%` → not-found без винятку; музикант з фото → `ogImage` = `images[0].url`, `ogImageWidth == null`; порядок опису: `summary` → `description` (коли `summary == null`, а також коли `summary == "  "`) → `tagline` → description головної (коли всі три `null` або порожні); `/` → title «Наші — карта українських митців» і description головної; `/about` → title «Про проєкт — Наші» і description = `Descriptions.shorten(about-текст)`; `/suggest` → `ogUrl` = `https://nashi.now/suggest`; `/about` → `ogImage` `https://nashi.now/og/og-about.jpg`, 1200×630, alt з `SeoTexts`; музикант з `origin == null` → JSON-LD без місця; JSON-LD музиканта містить `image` (лише для фото), `genre` (з `genres`) і `description`.

**Step 2: Run it and watch it fail**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoHeadServiceTest'` - expected: FAIL (класу немає)

**Step 3: Implement in the working branch**

`SeoHeadService` за поведінкою вище; JSON-LD як `LinkedHashMap` (порядок ключів стабільний для тестів).

**Step 4: Run it and watch it pass**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoHeadServiceTest'` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(seo): map a page path to its title, preview and structured data"`

---

### Task 1.4: Внутрішній ендпоінт фрагмента

**Files:**
- Create: `backend/src/main/java/com/nashi/seo/SeoHeadController.java`
- Test: `backend/src/test/java/com/nashi/seo/SeoHeadControllerIT.java`
- Test: `backend/src/test/java/com/nashi/seo/SeoHeadControllerTest.java`

**Interfaces:**
- Consumes: `SeoHeadService.headFor(String)` (1.3), `SeoHeadRenderer.render(SeoHead)` (1.2)
- Produces: `GET /internal/seo/head`, заголовок запиту `X-Seo-Path` (необов'язковий), відповідь 200 `text/html;charset=UTF-8`, тіло — фрагмент
- Integration points: nginx `location = /__seo/head` (3.2) проксіює сюди; `ContractConformanceIT` не змінюється (`@Hidden`)

**Behavior:**
Завжди 200. Без `X-Seo-Path` — фрагмент not-found. Будь-який `RuntimeException` з `SeoHeadService.headFor` або `SeoHeadRenderer.render` (Mongo недоступний, `MusicianMapper.toOrigin` на документі без `origin.region` тощо) ловиться в контролері, логується на `WARN` (шлях і клас винятку) і дає 200 з ПОРОЖНІМ тілом: сторінка йде без фрагмента, як при збої nginx-підзапиту, і існуюча сторінка не отримує `noindex`. Фрагмент not-found — лише з `SeoHeadService` (відсутній або неопублікований музикант через `NotFoundException`, невалідний slug, шлях поза маршрутами, відсутній заголовок), ніколи з обробника винятку. Контролер позначений `@io.swagger.v3.oas.annotations.Hidden`.

**Boundaries:**
Не додається в `contracts/openapi.yaml` і `IMPLEMENTED_OPERATIONS`.

**Verify:**
- `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoHeadControllerIT' --tests 'com.nashi.seo.SeoHeadControllerTest' --tests 'com.nashi.ContractConformanceIT'`

**Step 1: Write the failing test in the working branch**

`SeoHeadControllerIT extends MongoIT` (патерн `MusicianControllerIT`: `artists.deleteAll()` у `@BeforeEach`/`@AfterEach`): опублікований `band-a` → 200, `Content-Type` `text/html;charset=UTF-8`, тіло містить `<title data-seo>Бенд А — Наші</title>` і `http://localhost:5173/m/band-a`; `HIDDEN` `hidden` → `noindex` і немає «Прихований»; без заголовка → `Сторінку не знайдено — Наші`; springdoc `/v3/api-docs` не містить `/internal/seo/head`. Окремо unit-тест контролера (`SeoHeadControllerTest`, без Spring-контексту) з `SeoHeadService`, що кидає `IllegalStateException`: 200 і порожнє тіло (немає `noindex`, немає `<title`); і з `SeoHeadRenderer`, що кидає, — те саме.

**Step 2: Run it and watch it fail**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoHeadControllerIT'` - expected: FAIL (404 замість 200)

**Step 3: Implement in the working branch**

`@RestController` з `@GetMapping(value = "/internal/seo/head", produces = "text/html;charset=UTF-8")`.

**Step 4: Run it and watch it pass**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SeoHeadControllerIT' --tests 'com.nashi.seo.SeoHeadControllerTest' --tests 'com.nashi.ContractConformanceIT'` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(seo): internal endpoint that serves the head fragment for nginx"`

---

### Task 1.5: sitemap.xml

**Files:**
- Create: `backend/src/main/java/com/nashi/seo/SitemapService.java`
- Create: `backend/src/main/java/com/nashi/seo/SitemapController.java`
- Test: `backend/src/test/java/com/nashi/seo/SitemapControllerIT.java`

**Interfaces:**
- Consumes: `MongoTemplate` (проєкція `slug`, `updatedAt` колекції `artists` з `status = PUBLISHED`), `NashiProperties.siteBaseUrl()`, `com.nashi.api.ConditionalGet.respond(String version, String ifNoneMatch, Supplier<T> body)`
- Produces: `SitemapService { Sitemap build() }`, `record Sitemap(String version, String xml)` — одна вибірка на запит; `GET /sitemap.xml` → `application/xml;charset=UTF-8` за будь-якого `Accept`
- Integration points: nginx `location = /sitemap.xml` (3.2); `robots.txt` (2.1) посилається на `/sitemap.xml`

**Behavior:**
Документ `<?xml version="1.0" encoding="UTF-8"?>` + `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`: `<site>/`, `<site>/about`, далі `<site>/m/<slug>` за зростанням slug, `<lastmod>` `YYYY-MM-DD` в UTC або без нього. Значення XML-екрановані. Версія — SHA-256 від `siteBaseUrl` і рядків `slug|updatedAt`, перші 8 hex. `@Hidden`. `ConditionalGet.respond` не ставить `Content-Type` (`api/ConditionalGet.java:20-25`), тому контролер перекладає його результат у нову відповідь з тим самим статусом і заголовками та явним `contentType(application/xml;charset=UTF-8)`; `produces` на `@GetMapping` не ставиться (інакше `Accept: text/html` дав би 406).

**Boundaries:**
Без індексу sitemap і без кешу між запитами.

**Verify:**
- `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SitemapControllerIT'`

**Step 1: Write the failing test in the working branch**

`SitemapControllerIT extends MongoIT` з `artists.deleteAll()` у `@BeforeEach` і `@AfterEach` (база спільна для всіх IT): три `PUBLISHED` і один `HIDDEN` через `artists.save`; `updatedAt` заповнює аудит (`@LastModifiedDate`, `Artist.java:69`), тому після збереження тест виставляє його напряму через `MongoTemplate.updateFirst(... new Update().set("updatedAt", Instant.parse("2026-11-28T11:55:56Z")))` для одного і `new Update().unset("updatedAt")` для іншого → рівно п'ять `<loc>`, `<lastmod>2026-11-28</lastmod>`, у запису без `updatedAt` немає `lastmod`, `Content-Type` починається з `application/xml`; повтор з `If-None-Match` = ETag → 304 без тіла; після публікації четвертого — інший ETag; після `$set` іншого `updatedAt` тому самому артисту — інший ETag; запит з `Accept: text/html` → 200 і `Content-Type` `application/xml`; `/v3/api-docs` не містить `/sitemap.xml`.

**Step 2: Run it and watch it fail**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SitemapControllerIT'` - expected: FAIL (404)

**Step 3: Implement in the working branch**

Сервіс і контролер за інтерфейсами; відповідь через `ConditionalGet.respond`.

**Step 4: Run it and watch it pass**

Run: `cd backend && ./gradlew test --no-daemon --tests 'com.nashi.seo.SitemapControllerIT'` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(seo): sitemap.xml of published artists with an ETag"`

---

### Task 2.1: robots.txt у збірці web

**Files:**
- Create: `web/static/robots.txt`
- Modify: `web/vite.config.ts` (масив `targets` у `viteStaticCopy`, рядки 21–29)
- Modify: `web/scripts/check-bundle.mjs` (нова експортована функція і виклик у `main()`)
- Test: `web/scripts/static-files.test.mjs`
- Test: `web/scripts/check-bundle.test.mjs`

**Interfaces:**
- Consumes: `web/static/og/*.jpg` і запис `{ src: 'static/og/*.jpg', dest: 'og' }` з гілки `feat/seo-visuals`
- Produces: `dist/robots.txt`; `export function staticFileErrors(exists: (path) => boolean): string[]` у `check-bundle.mjs` — помилка на кожен відсутній `robots.txt`, `og/og-default.jpg`, `og/og-about.jpg`, `og/og-suggest.jpg`
- Integration points: nginx віддає його як файл (3.2); `npm run test:scripts -w web` запускає `scripts/*.test.mjs` і в CI стоїть ДО `npm run build -w web` (`.github/workflows/deploy.yml:50-52`), тому тест не читає `dist/`; `npm run check:bundle -w web` іде в CI одразу після збірки (`deploy.yml`), тож вміст `dist/` перевіряє він

**Behavior:**
Вміст рівно як у spec `seo-crawl-files`. Після `npm run build -w web` є `dist/robots.txt` і `dist/og/og-default.jpg`, `og-about.jpg`, `og-suggest.jpg`.

**Boundaries:**
Без змін `publicDir`.

**Verify:**
- `npm run test:scripts -w web`
- `npm run build -w web && npm run check:bundle -w web` - expected: `bundle budgets OK`

**Step 1: Write the failing test in the working branch**

`static-files.test.mjs` (node:test), без збірки: `web/static/robots.txt` має рівно вміст зі spec; `web/static/og/og-default.jpg`, `og-about.jpg`, `og-suggest.jpg` існують (текст `vite.config.ts` не grep-ається). `check-bundle.test.mjs`: `staticFileErrors(() => true)` — порожній масив; `staticFileErrors(p => p !== 'robots.txt')` — одна помилка з `robots.txt`; без `og/og-about.jpg` — одна помилка з ним.

**Step 2: Run it and watch it fail**

Run: `npm run test:scripts -w web` - expected: FAIL (`web/static/robots.txt` відсутній)

**Step 3: Implement in the working branch**

Файл, запис `{ src: 'static/robots.txt', dest: '.' }` у `targets`, `staticFileErrors` і її виклик у `main()` з `existsSync(join(dist, p))`.

**Step 4: Run it and watch it pass**

Run: `npm run test:scripts -w web && npm run build -w web && npm run check:bundle -w web` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(web): ship robots.txt that points to the sitemap"`

---

### Task 2.2: SSI-директива в оболонці й передача заголовка клієнту

**Files:**
- Modify: `web/index.html` (рядок з `<title>Наші</title>`)
- Create: `web/src/app/seoHandover.ts`
- Modify: `web/src/app/App.tsx` (після `const router = createRouter()`)
- Modify: `web/scripts/check-bundle.mjs` (ще одна експортована функція і виклик у `main()`)
- Test: `web/src/app/seoHandover.test.ts`
- Test: `web/scripts/check-bundle.test.mjs`

**Interfaces:**
- Consumes: `createRouter()` з `web/src/app/router.tsx` (тип `Router` з `react-router-dom`: `router.subscribe(listener)`, `router.state.location`)
- Produces: `export function installSeoHandover(router: { state: { location: { pathname: string } }; subscribe(fn: (state: { location: { pathname: string } }) => void): () => void }, doc?: Document): () => void`
- Produces також: `export function shellErrors(html: string): string[]` у `check-bundle.mjs` — помилка, якщо в `index.html` немає рівно однієї директиви `include virtual="/__seo/head"` або є `<title`
- Integration points: `App.tsx` викликає `installSeoHandover(router)` один раз на рівні модуля; `check:bundle` у CI ловить збірку, що загубила директиву

**Behavior:**
`<title>Наші</title>` в `index.html` замінюється на SSI-коментар `include virtual="/__seo/head"` (синтаксис SSI nginx: коментар HTML, що починається з `#`). `installSeoHandover` запам'ятовує початковий `pathname` (без кінцевого слеша); при першому оновленні стану з іншим `pathname` видаляє всі `head [data-seo]` і відписується. Оновлення з тим самим `pathname` нічого не видаляє: `MapPage` на першому рендері робить `navigate(..., { replace: true })` з новим `key` і додає `?discipline=MUSIC` (`web/src/ui/map/useMapController.ts:318-333`), а `?musician=` прибирається replace-навігацією — це не перехід між маршрутами.

**Boundaries:**
Не рендерить заголовків сторінок (це 2.3).

**Verify:**
- `cd web && npx vitest run src/app/seoHandover.test.ts`
- `npm run test:scripts -w web && npm run build -w web && npm run check:bundle -w web` - expected: `bundle budgets OK` (директива на місці, `<title` немає)

**Step 1: Write the failing test in the working branch**

`seoHandover.test.ts`: у `document.head` два елементи з `data-seo` і один без; фейковий роутер зі `subscribe`; оновлення з тим самим `pathname` і іншим search (`/` → `/?discipline=MUSIC`) — обидва `data-seo` лишаються; `/about` → `/about/` — лишаються; оновлення з новим `pathname` — їх немає, третій лишається; другий перехід нічого не ламає. Другий тест — справжній `createMemoryRouter(appRoutes, …)` під `<Providers>` з `web/src/app/providers.tsx` (як у застосунку), з MSW і тими самими моками карти, що в `web/src/pages/MapPage.test.tsx:14-54` (`MapView`, `MapOverlays`, `MapMarkers`, `PinDots`, `useMapController`, `usePublicConfig`): для `initialEntries: ['/']` і `['/m/<slug з MSW-фікстури>']` після першого рендеру й завантаження даних `[data-seo]` на місці; оскільки `useMapController` замоканий і сам не навігує, тест явно робить `router.navigate('/?discipline=MUSIC', { replace: true })` і `router.navigate(router.state.location, { replace: true })` (той самий location, новий `key`) — після обох `[data-seo]` на місці. `afterEach` видаляє з `document.head` усе, що з `data-seo`. `check-bundle.test.mjs`: `shellErrors` на HTML з однією директивою й без `<title` — порожньо; без директиви — помилка; з `<title>Наші</title>` — помилка.

**Step 2: Run it and watch it fail**

Run: `cd web && npx vitest run src/app/seoHandover.test.ts` - expected: FAIL (модуля немає)

**Step 3: Implement in the working branch**

Модуль і виклик в `App.tsx`; правка `index.html`; `shellErrors` і її виклик у `main()`.

**Step 4: Run it and watch it pass**

Run: `cd web && npx vitest run src/app/seoHandover.test.ts` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(web): drop the server head tags after the first in-app navigation"`

---

### Task 2.3: Заголовок і опис кожної сторінки на клієнті

**Files:**
- Create: `web/src/ui/layout/PageHead.tsx`
- Modify: `web/src/core/i18n/defaults.uk.ts` (нові ключі `seo.*` перед `} as const`, рядок 331)
- Modify: `web/src/pages/MapPage.tsx` (у `return`, рядок 50)
- Modify: `web/src/pages/AboutPage.tsx`, `web/src/pages/SuggestPage.tsx`, `web/src/pages/NotFoundPage.tsx`
- Modify: `web/src/pages/MusicianPage.tsx:13-31` (замінити власні `shorten` і `<title>`/`<meta>` на `PageHead`)
- Test: `web/src/ui/layout/PageHead.test.tsx`
- Test: `web/src/core/i18n/seoCopy.test.ts`
- Test: `web/src/ui/layout/shortenDescription.test.ts`

**Interfaces:**
- Consumes: `useCopy()` і `createCopy(overrides)` (`web/src/core/i18n/copy.ts`), `web/src/design/copy.uk.json`, `contracts/seo/pages.uk.json` (1.1), `contracts/test-vectors/shorten-description.json` (1.2)
- Produces: `export function PageHead(props: { title: string; description?: string | null; noindex?: boolean })` і `export function shortenDescription(text: string): string` (те саме правило, що `Descriptions.shorten`); ключі `seo.home.title`, `seo.home.description`, `seo.about.title`, `seo.suggest.title`, `seo.suggest.description`, `seo.notFound.title`
- Integration points: п'ять сторінок рендерять `PageHead`; `MapPage` — лише коли поточний шлях не `/suggest` (`useMatch('/suggest')`), щоб на `/suggest` лишався один `<title>`

**Behavior:**
`PageHead` рендерить `<title>`, `meta description` (якщо є), `meta robots noindex` (якщо `noindex`). Сторінки: Map — home; About — `seo.about.title` + `shortenDescription(t('about.intro'))`; Suggest — suggest + `noindex`; NotFound — notFound + description головної + `noindex`; Musician — `{name} — Наші` + опис за правилом, а поки дані вантажаться або запит упав не з 404 — `PageHead` з title `t('app.name')` («Наші») без опису (404 рендерить `NotFoundPage` зі своїм `PageHead`). Пробільні символи для trim і «непорожнього» — той самий набір `[ \t\n\r\u00A0]`, що в Java (1.2), одна константа поруч із `shortenDescription`.

**Boundaries:**
Без змін `web/src/design/copy.uk.json` (його перезаписує design-sync).

**Verify:**
- `cd web && npx vitest run src/ui/layout/PageHead.test.tsx src/core/i18n/seoCopy.test.ts src/ui/layout/shortenDescription.test.ts src/pages`

**Step 1: Write the failing test in the working branch**

`seoCopy.test.ts` імпортує `../../../../contracts/seo/pages.uk.json` (як `web/src/core/map/mapData.test.ts:2` імпортує `contracts/test-vectors`) і порівнює з тим, що клієнт показує: `createCopy(copyOverrides)` з `web/src/design/copy.uk.json` для ключів `seo.*` та `about.intro`. Жодних імпортів з `backend/`: Docker-образ web його не містить. Повнороутерні тести рендерять під `<Providers>` з `web/src/app/providers.tsx` з моками карти з `MapPage.test.tsx:14-54`; `afterEach` чистить `document.head` від `data-seo`. `PageHead.test.tsx`: `noindex` дає `meta[name=robots]`; рендер маршрутів `/suggest` і `/suggest/` (дочірній маршрут карти, як у `web/src/app/router.tsx`) дає рівно один `<title>` у `document.head` — «Запропонувати митця — Наші». `MusicianPage`: MSW-відповідь на музиканта затримана (`delay('infinite')` або проміс, що резолвиться в кінці тесту) — `document.title` = «Наші»; відповідь 500 — «Наші». `shortenDescription.test.ts` імпортує `../../../../contracts/test-vectors/shorten-description.json` і проганяє всі вектори; окремо — `summary = "  "` падає на `description`. Сценарій «Перехід з головної на музиканта» (моки як у `MapPage.test.tsx:14-54`): `createMemoryRouter(appRoutes, { initialEntries: ['/'] })` + `installSeoHandover`, у `head` серверний `<title data-seo>`; `router.navigate('/m/<slug з MSW-фікстури>')` → `document.title` = `{name} — Наші`, `[data-seo]` немає. Старий `shorten` (`MusicianPage.tsx:14`) замінюється на `shortenDescription`; наявні тести `MusicianPage.test.tsx:117-123` перевіряють лише `toContain` і мають лишитися зеленими.

**Step 2: Run it and watch it fail**

Run: `cd web && npx vitest run src/ui/layout/PageHead.test.tsx src/core/i18n/seoCopy.test.ts src/ui/layout/shortenDescription.test.ts` - expected: FAIL

**Step 3: Implement in the working branch**

Компонент, ключі, підключення на п'яти сторінках.

**Step 4: Run it and watch it pass**

Run: `cd web && npx vitest run src/ui/layout/PageHead.test.tsx src/core/i18n/seoCopy.test.ts src/ui/layout/shortenDescription.test.ts src/pages` - expected: PASS

**Step 5: Commit**

`git commit -m "feat(web): every page sets its own title and description"`

---

### Task 3.1: Smoke-перевірка через nginx

**Files:**
- Create: `infra/scripts/seo-smoke.sh`
- Create: `infra/scripts/seo-smoke-seed.sh`
- Create: `infra/scripts/seo-backend-down-check.sh`

**Interfaces:**
- Consumes: базовий URL першим аргументом; обов'язкова змінна `SEO_SITE_BASE` — очікуваний `nashi.site-base-url` (локальний стек `http://localhost:4175`, `infra/docker-compose.yml:79`; прод `https://nashi.now`), без неї exit 1; опційно `SEO_SMOKE_SLUG` (опублікований slug; без нього береться перший з `/api/v2/musicians?size=1` через `grep -o '"slug":"[^"]*"'`; якщо список порожній — exit 1 з повідомленням `no published musician: run infra/scripts/seo-smoke-seed.sh`). `seo-smoke-seed.sh` вставляє в локальний Mongo (`docker compose -f infra/docker-compose.yml exec -T mongo mongosh nashi_v2`, колекція `artists`) одного артиста через `updateOne({slug: 'seo-smoke-band'}, {$set: …}, {upsert: true})`: `slug`, `name: 'Smoke Band'`, `nameNormalized`, `kind: 'BAND'`, `status: 'PUBLISHED'`, `disciplines: ['MUSIC']`, `summary`, `origin` з полями `com.nashi.artist.Origin` (`placeId`, `placeName: 'Львів'`, `region: 'LVIV'`, `basis: 'FORMATION'`, `precision: 'CITY'`, `center` GeoJSON — поле `Origin.center`, `artist/Origin.java:7-8`), `pin` GeoJSON `Point`, `version: NumberLong(0)`, `publishedAt`, `updatedAt`; без фото; повторний запуск безпечний
- Produces: exit 0 і рядок `seo smoke: N checks passed` або exit 1 і список провалів; `seo-backend-down-check.sh <base-url>` — exit 0 і `backend-down: N checks passed` або exit 1
- Integration points: запускається локально до PR і проти `https://nashi.now` після деплою (design D11)

**Behavior:**
Перевірки: `/robots.txt` 200 `text/plain` з `Sitemap:`; `/sitemap.xml` 200 `application/xml`, починається з `<?xml`, перший `<loc>` рівно `$SEO_SITE_BASE/`, кількість `<loc>` = `totalItems` з `/api/v2/musicians?size=1` (без фільтрів — усі `PUBLISHED`, `MusicianQueryService.java:37-44`) + 2; `/` 200 з `og:title` і `WebSite`, `og:image` рівно `$SEO_SITE_BASE/og/og-default.jpg`; для `/`, `/about`, `/suggest` шлях з `og:image` через базовий URL — 200 `image/jpeg`; `/m/<slug>` 200 з `og:title`, `ld+json`, `Cache-Control: no-cache`; `/m/takoho-nemaie` 200 з `noindex`; `/suggest` 200 з `noindex`; `/about/` 200, `href` canonical рівно `$SEO_SITE_BASE/about`; `curl --compressed` (`Accept-Encoding: gzip`) на `/about` і `/xyz` — тіло з `data-seo` і `<title data-seo>Про проєкт — Наші</title>` (кирилиця ціла після SSI + gzip; для `/xyz` — `Сторінку не знайдено — Наші`); `/m/<slug>` — `href` canonical рівно `$SEO_SITE_BASE/m/<slug>`; `/xyz` 404 з `noindex`; `/llms.txt` 404; `/index.html` 404; `/m/a/b` 404; `/artistsx` 404; `/assets/nope.js` 404 без `id="root"`; `/geo/nope.geojson` 404 без `id="root"`; `curl -H 'Accept: application/json' /about` — `<head>` без `"status"`; `curl -H 'If-None-Match: "abc"' /m/<slug>` — 200 з `data-seo`; `/artists/x` 301 з `Location` рівно `/`; `/submit/artist` 301 з `Location` рівно `/suggest`; `/__seo/head` 404; `/internal/seo/head` 404 з `id="root"` (оболонка, бо поза маршрутами; бекенд ззовні недосяжний); `/og/og-default.jpg` 200 `image/jpeg`; перший `/assets/*.js` з HTML — `immutable`; `HEAD /xyz` 404, `HEAD /m/<slug>` 200; жодна відповідь не містить `an error occurred while processing the directive`.

**Boundaries:**
`seo-smoke.sh` лише читає й нічого не змінює; `seo-smoke-seed.sh` пише лише в локальний Mongo і проти проду не запускається.

**Verify:**
- `bash -n infra/scripts/seo-smoke.sh && bash -n infra/scripts/seo-smoke-seed.sh && bash -n infra/scripts/seo-backend-down-check.sh` - expected: без виводу, exit 0 (поведінку перевіряє Verify задачі 3.2)

**Step 1: Write the failing test in the working branch**

Скрипт і є тестом; перший запуск проти поточного стеку має впасти: `/xyz` дає 200, немає `og:title`.

`seo-backend-down-check.sh <base-url>` (лише локальний стек; `trap … EXIT` за будь-якого результату робить `unpause backend`, `up -d --wait backend` і `restart web` для `docker compose -f infra/docker-compose.yml --profile web`): фаза «мовчить» — `pause backend` (заморожений процес не відповідає, а з'єднання, ймовірно, приймає ядро — не перевірено; нижня межа часу це доводить), `GET /about` → 200, `GET /xyz` → 404, обидва без `data-seo` і без `an error occurred`, `time_total` < 2.5 с і ≥ 0.9 с; `unpause backend`; фаза «зупинений» — `stop backend`, ті самі перевірки без нижньої межі часу. Кожна перевірка — явне порівняння коду, часу (`curl -w '%{http_code} %{time_total}'`) і тіла з файлу; `OK`/`FAIL` на рядок, exit 1 на будь-якому `FAIL`.

**Step 2: Run it and watch it fail**

Run: `SEO_SITE_BASE=http://localhost:4175 bash infra/scripts/seo-smoke.sh http://127.0.0.1:4175` - expected: FAIL до 3.2

**Step 3: Implement in the working branch**

bash + curl, `set -uo pipefail` (без `-e`: провал однієї перевірки не обриває решту); кожна відповідь — `curl -s -D <файл заголовків> -o <файл тіла>`, заголовки з `tr -d '\r'`, потім `grep` по файлу; функція `check <name> <command…>` рахує провали й не виходить; підсумок наприкінці; `trap` прибирає тимчасовий каталог.

**Step 4: Run it and watch it pass**

Run: `SEO_SITE_BASE=http://localhost:4175 bash infra/scripts/seo-smoke.sh http://127.0.0.1:4175` - expected: PASS після 3.2

**Step 5: Commit**

`git commit -m "test(infra): smoke script for the SEO behaviour behind nginx"`

---

### Task 3.2: nginx: SSI, маршрути, 404, 301 і sitemap

**Files:**
- Modify: `infra/nginx/web.conf:66-75` (location оболонки й `/`) і нові location
- Modify: `infra/docker-compose.prod.yml:112` (healthcheck web: `http://127.0.0.1/about` замість `http://127.0.0.1/`)

**Interfaces:**
- Consumes: підтверджений прототипом 0.1 спосіб передачі URI; `GET /internal/seo/head` (1.4), `GET /sitemap.xml` (1.5), `dist/robots.txt`, `dist/og/*` (2.1), SSI-директива (2.2)
- Produces: поведінка зі specs `spa-route-status` і частина `seo-page-head` (вставка, таймаут, `internal`)
- Integration points: `infra/docker-compose.yml` (сервіс `web`, без змін); `infra/docker-compose.prod.yml` — лише рядок healthcheck web; `deploy.sh:17` чекає healthcheck (`up --wait`) і відкочує реліз, якщо той червоний, тож healthcheck на `/about` ловить зламану regex-location маршрутів (`/about` — маршрут SPA, без бази; при збої бекенда SSI-підзапит здається за ≤ 2 с, менше за `timeout: 3s` healthcheck)

**Behavior:**
Блоки location беруться цілком з робочого `prototypes/ssi/default.conf` задачі 0.1. Зміст: `absolute_redirect off;` на рівні `server`; `location = /__seo/head { internal; proxy_pass http://backend:8080/internal/seo/head; <варіант передачі URI з README 0.1>; proxy_set_header Accept "text/html"; proxy_set_header Accept-Encoding ""; proxy_connect_timeout 1s; proxy_read_timeout 1s; proxy_pass_request_body off; proxy_intercept_errors on; error_page 300 301 302 303 304 307 308 400 401 403 404 405 406 409 410 413 415 429 500 501 502 503 504 =200 /__seo/empty; }` і `location = /__seo/empty { internal; return 200 ""; }` (`stub` не підходить: прототип 0.1 показав, що з ним тіло 500 бекенда потрапляє в сторінку); маршрути SPA через `location ~ ^/(about|suggest|m/[^/]+)/?$` і `location = /` → `try_files /index.html =404`, і в КОЖНІЙ з цих location — `ssi on; ssi_silent_errors on; add_header Cache-Control "no-cache";`; `location = /index.html { internal; ssi on; ssi_silent_errors on; add_header Cache-Control "no-cache"; }`; V1 `location ~ ^/(artists|events|news|radio)(/|$) { return 301 /; }` і `location ~ ^/submit(/|$) { return 301 /suggest; }`; `location = /sitemap.xml` проксі на бекенд; `location /` → `try_files $uri =404` з `error_page 404 /index.html` ЛИШЕ всередині цієї location (не на рівні `server`): `/assets/`, `/geo/`, `/api/`, `/sitemap.xml` лишають свої звичайні 404; статичні файли з `location /` (`robots.txt`, `og/*`) віддаються з `Cache-Control: no-cache`, як усе з цієї location сьогодні. У `gzip_types` додати `application/xml`. Маршрути `/design-admin` і `/design-адмінка` (лише у збірці з `VITE_DESIGN_ADMIN=1`, демо на тестовому сервері) отримають HTTP 404 з оболонкою; SPA все одно рендерить сторінку — прийнятно, бо прод-збірка цих маршрутів не має. `/api/`, `/api/v2/admin/`, `/assets/`, `/geo/` — без змін. `nginx -t` в образі під час збірки не додається: він резолвить `backend` з `proxy_pass`, а на етапі збірки такого хоста немає. Конфіг перевіряється `nginx -t` з `--add-host backend:127.0.0.1` (Verification) і smoke.

**Boundaries:**
Без заголовків безпеки й без змін зовнішнього nginx; у `docker-compose.prod.yml` — лише URL healthcheck web.

**Verify:**
- `MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W)/infra/nginx/web.conf:/etc/nginx/conf.d/default.conf:ro" --add-host backend:127.0.0.1 nginx:1.27-alpine nginx -t` - expected: `syntax is ok`, `test is successful`
- `infra/scripts/local-up.sh --with-web && bash infra/scripts/seo-smoke-seed.sh && SEO_SITE_BASE=http://localhost:4175 bash infra/scripts/seo-smoke.sh http://127.0.0.1:4175` - expected: exit 0, `seo smoke: N checks passed`
- `bash infra/scripts/seo-backend-down-check.sh http://127.0.0.1:4175` - expected: exit 0, `backend-down: N checks passed` (сценарії «бекенд мовчить» і «бекенд зупинений»; скрипт сам повертає бекенд і робить `restart web`, бо після перезапуску бекенд може отримати іншу IP-адресу, а nginx резолвить її при старті); після нього `docker compose -f infra/docker-compose.yml --profile web ps` — `backend` і `web` `healthy`
- `grep -c 'http://127.0.0.1/about' infra/docker-compose.prod.yml` - expected: `1`

**Step 1: Write the failing test in the working branch**

Тест — smoke-скрипт із задачі 3.1, написаний раніше. Запустити його на поточному конфігу.

**Step 2: Run it and watch it fail**

Run: `infra/scripts/local-up.sh --with-web && bash infra/scripts/seo-smoke-seed.sh && SEO_SITE_BASE=http://localhost:4175 bash infra/scripts/seo-smoke.sh http://127.0.0.1:4175` - expected: FAIL (`/xyz` 200, немає `og:title`)

**Step 3: Implement in the working branch**

Конфіг за поведінкою вище, з коментарями в стилі файлу; рядок healthcheck у `docker-compose.prod.yml`.

**Step 4: Run it and watch it pass**

Run: усі чотири команди з Verify - expected: PASS

**Step 5: Commit**

`git commit -m "feat(infra): nginx injects the server head, answers 404 off-route and redirects V1 addresses"`
