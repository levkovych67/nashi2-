## Context

nashi.now — SPA на React 19 (`web/`), яку віддає nginx web-контейнера (`infra/nginx/web.conf`, образ
`infra/web.Dockerfile`, `nginx:1.27-alpine`). nginx проксіює `/api/` на Spring Boot бекенд (`backend:8080`). Перед
web-контейнером стоїть зовнішній nginx сервера з TLS, налаштований вручну (`infra/DEPLOY.md` розділ 4), у репо його
конфігу немає.

Рішення спершу писалися по застарілому локальному `main` (`351e75a`), потім звірені з `origin/main` (`18a7b4b`):
`/suggest` там — дочірній маршрут карти (вікно поверх неї), `AppShell` — layout-маршрут, маршрут `/design-admin` є лише
у збірці з `VITE_DESIGN_ADMIN=1` (демо на тестовому сервері, не прод), проєкт охоплює вісім дисциплін митців
(`Discipline`), а в `web.conf` є окрема location `/api/v2/admin/`. На Windows `origin/main` не розгортається через
файл з двокрапкою в імені; виправлення — гілка `fix/e2e-windows-fixture-name`, на якій стоїть `feat/seo-visuals`.

Сьогодні `location /` робить `try_files $uri /index.html`, тож будь-який шлях, включно з `/robots.txt`,
`/sitemap.xml` і `/this-page-does-not-exist-xyz`, отримує 200 і ту саму оболонку з `<title>Наші</title>`. Мета-теги
є лише на клієнті і лише в `MusicianPage` (`<title>` і `meta description` через React 19). Бекенд не має доступу до
зібраного `index.html`. Абсолютну адресу сайту бекенд знає з `nashi.site-base-url` (`NashiProperties.siteBaseUrl`),
нею вже формуються посилання `/m/<slug>` у Telegram. Умовні GET з ETag уже реалізовані в
`com.nashi.api.ConditionalGet` і використовуються `MapController` і `FilterController`.

`main` автоматично деплоїться в продакшн (`.github/workflows/deploy.yml`, коміт `351e75a`).

## Goals / Non-Goals

**Goals:**

- Title, description, canonical, OG, robots і JSON-LD у першому HTML кожної сторінки, без виконання JS.
- Справжні `robots.txt` і `sitemap.xml`.
- HTTP 404 для шляхів, що не є маршрутами SPA.
- Прев'ю посилань у месенджерах з назвою, описом і картинкою.

**Non-Goals:**

- Заголовки безпеки (окрема зміна `security-headers`).
- HTML-сторінка-список музикантів.
- Продуктивність карти, IndexNow, кешування фрагмента.
- HTTP 404 для видаленого або неопублікованого музиканта.
- Зміни зовнішнього nginx сервера.

## Decisions

### D1. Мета-теги вставляє nginx SSI з фрагментом від бекенда

`web/index.html` містить у `<head>` SSI-директиву `include virtual`, яка викликає внутрішню location nginx, а та
проксіює запит на бекенд. Бекенд повертає лише фрагмент `<head>`. nginx вставляє його в оболонку на льоту.

Розглянуті альтернативи:

- **Бекенд віддає всю сторінку `/m/*`**, беручи шаблон оболонки з web-контейнера. Дає справжній 404 для видаленого
  музиканта, але створює циклічну залежність бекенда від web під час запиту й вимагає стежити за актуальністю шаблону
  після кожного деплою. Відкинуто: більше рухомих частин заради одного коду відповіді.
- **Пререндер 7,5 тис. сторінок при збірці web.** Збірка відбувається лише при деплої, а музиканти публікуються
  щодня через модерацію. Нові сторінки до наступного деплою були б без мета-тегів. Відкинуто.

Бекенд нічого не знає про асети, а web нічого не знає про дані: шов між ними — один HTTP-фрагмент.

### D2. 404 через білий список маршрутів у nginx; невідомий музикант — 200 з `noindex`

nginx знає чотири маршрути SPA (`/`, `/about`, `/suggest`, `/m/<сегмент>`, кожен з необов'язковим кінцевим слешем).
Інші шляхи, що не є файлами збірки, отримують 404 через `error_page 404` з тією самою оболонкою і фрагментом
«не знайдено». `location = /index.html` позначена `internal`, тож прямий запит `/index.html` теж дає 404.

Невідомий або неопублікований slug отримує 200 з `noindex`. Google для SPA офіційно приймає `noindex` як заміну 404.

Альтернатива: бекенд повертає код відповіді, а nginx склеює оболонку з двох половин, щоб і для видаленого музиканта
був справжній 404. Відкинуто: удвічі складніша конфігурація nginx заради випадку, який `noindex` уже закриває.

### D2a. Старі адреси V1 — 301 на найближчу сторінку V2

V1 мав маршрути `/artists/:slug`, `/events`, `/news`, `/radio`, `/submit` (`v1/frontend/src/app/router.tsx`). Невідомо,
чи жив V1 на nashi.now і чи проіндексовані ці адреси. Щоб D2 не перетворив можливі проіндексовані сторінки на 404,
nginx відповідає 301: `/artists*`, `/events*`, `/news*`, `/radio*` → `/`, `/submit*` → `/suggest`, по межі сегмента.

Альтернативи: просто 404 (відкинуто: ризик втратити проіндексовані сторінки, якщо V1 був на цьому домені);
301 кожного артиста на його нову сторінку (неможливо: слаги V1 не збережені при міграції,
`V1ArtistMapper.java:28-29`).

### D3. Ендпоінти бекенда лежать поза `/api/v2` і не входять у публічний контракт

- Фрагмент: `GET /internal/seo/head` з заголовком `X-Seo-Path: <оригінальний URI клієнта>` →
  `text/html; charset=UTF-8`, завжди 200. Непередбачений виняток при побудові фрагмента дає 200 з порожнім тілом, а не
  фрагмент «не знайдено»: інакше збій бекенда на одному документі ставив би `noindex` існуючій сторінці. Шлях іде заголовком, а не query-параметром, бо `$request_uri` може містити
  `&` і `#`, які зламали б параметр.
- Sitemap: `GET /sitemap.xml` → `application/xml` за будь-якого `Accept`: тип ставиться явно у відповіді, без `produces`
  (`ConditionalGet` типу не ставить, а `produces` дав би 406 на `Accept: text/html`).

Обидва позначені `@Hidden` для springdoc і не додаються в `contracts/openapi.yaml`, бо це не API для клієнта.
`ContractConformanceIT` порівнює лише операції зі свого списку, тож нові ендпоінти його не зачіпають. nginx
проксіює ззовні тільки `/api/` і `= /sitemap.xml`, тому `/internal/` ззовні недосяжний. Внутрішня location nginx для
фрагмента (`/__seo/head`) позначена `internal`, тож прямий зовнішній запит до неї дає 404.

Шлях сторінки nginx передає бекенду заголовком `X-Seo-Path` з оригінального запиту клієнта (`$request_uri`), а не з `$uri`: після
`try_files` і `error_page` `$uri` уже дорівнює `/index.html`. Бекенд сам відрізає query-рядок і кінцевий слеш.

Rate-limit бекенда вмикається явно в окремих контролерах (`LikeController`, сабміти), тож на нові ендпоінти не
поширюється.

### D4. Тексти статичних сторінок — один JSON-ресурс бекенда, копія в web під тестом

Тексти для `/`, `/about`, `/suggest` і «не знайдено» лежать у `contracts/seo/pages.uk.json` — спільному для бекенда й
web місці, як `contracts/geo/regions-meta.json`: `processResources` бекенда копіює файл у `seo/pages.uk.json`, а
Docker-образи обох сервісів уже копіюють `contracts/`. Клієнт тримає ті самі рядки в `defaults.uk.ts` (ключі `seo.*`),
а тест web порівнює з JSON те, що клієнт справді показує: `createCopy(copyOverrides)` з `web/src/design/copy.uk.json`.

Альтернатива: клієнт бере тексти з бекенда через API. Відкинуто: зайвий запит і зайва операція в публічному контракті
заради шести рядків.

### D5. Клієнт прибирає серверні теги після першої навігації

React 19 (`createRoot`, без гідрації) вставляє свій `<title>` ПЕРЕД наявним `head > title`, тож `document.title` іде за
клієнтом і без прибирання (перевірено пробою на react-dom 19.2.9). Але серверні canonical, `og:*`, description і JSON-LD
лишились би від першої сторінки на всіх наступних. Тому всі теги фрагмента мають
атрибут `data-seo`. Клієнт видаляє `[data-seo]` при першій зміні `pathname` у роутері (не `key` і не query: карта на першому рендері робить
replace-навігації), але не при першому завантаженні. Видалення вузлів, якими React не володіє, React не ламає (та сама
проба: повторний рендер після видалення проходить).
Кожна з п'яти сторінок (`MapPage`, `AboutPage`, `SuggestPage`, `MusicianPage`, `NotFoundPage`) рендерить свій `<title>`
і `meta description`.

Альтернатива: прибирати `[data-seo]` одразу при старті SPA. Відкинуто: поки сторінка музиканта вантажить дані,
заголовок вкладки був би порожнім, а краулери, що виконують JS, могли б побачити сторінку без мета-тегів.

### D6. `robots.txt` статичний, з доменом продакшну

`web/static/robots.txt` з `Sitemap: https://nashi.now/sitemap.xml`, у збірку його копіює `viteStaticCopy`
(`web/vite.config.ts`), бо `web/public/` у прод-збірку не потрапляє (`publicDir: mock ? 'public' : false`). Локальний стек віддає той самий файл, і це не має
значення, бо його ніхто не сканує.

Альтернатива: генерувати robots на бекенді з `nashi.site-base-url`. Відкинуто: ще один ендпоінт заради домену, який
не змінюється.

### D7. Sitemap збирається на запит, з ETag

Одна проєкція опублікованих артистів: тільки `slug` і `updatedAt`. Версія для ETag — SHA-256 від відсортованого списку
пар `slug|updatedAt` і бекендового `site-base-url`, перші 8 hex-символів, як у `MapService`. Відповідь через
`ConditionalGet.respond`. Один файл без індексу sitemap: 7,5 тис. URL проти ліміту 50 тис.

### D8. JSON-LD

`MusicGroup` для `BAND`, `Person` для `PERSON`, `WebSite` для головної. Набір полів — у specs `seo-page-head`. JSON
серіалізує Jackson, після чого кожен `<` замінюється на `\u003c`.

### D9. Картинки прев'ю — брендові JPG з гілки `feat/seo-visuals`

`/og/og-default.jpg` (головна, «не знайдено», музикант без фото), `/og/og-about.jpg`, `/og/og-suggest.jpg`, кожна
1200×630. Їх рендерить `web/scripts/og-render.mjs` з `docs/assets/og-src/` у `web/static/og/`, а `viteStaticCopy`
копіює в `dist/og/`. Адреси сталі, без хешу, бо `og:image` абсолютний. Зміна будується поверх `feat/seo-visuals`.

Альтернатива: згенерувати заглушку з `logo.svg` (попередній варіант D9). Відкинуто після появи брендових картинок
(grilling D4a). Рамка D з фото чи ініціалами для музикантів — окрема задача серверного рендеру карток.

### D10. Збої та швидкість

У внутрішній location фрагмента: `proxy_connect_timeout 1s`, `proxy_read_timeout 1s` (разом ≤ 2 с; healthcheck web має
`timeout: 3s`), `proxy_set_header Accept "text/html"` (інакше `Accept: application/json` клієнта дає 406 від
`produces`), `proxy_intercept_errors on` з `error_page` на порожній фрагмент. `ssi on`, `ssi_silent_errors on` і
`add_header Cache-Control "no-cache"` стоять у кожній location, що віддає оболонку (на рівні `server` `ssi` не
вмикається, інакше парсився б і сам фрагмент). `absolute_redirect off`, щоб 301 мали відносний `Location`.
Бекенд недоступний або повільний — сторінка йде без фрагмента з тим самим кодом. Healthcheck web у
`infra/docker-compose.prod.yml` перевіряє `/about`, а не `/` (рішення користувача 2026-12-20): `/about` іде через
regex-location маршрутів і SSI, тож помилка в них валить healthcheck, і `deploy.sh` (`up --wait`) відкочує реліз; бази
`/about` не потребує. Фрагмент не кешується: одне
завантаження HTML дає один підзапит і один пошук артиста за slug, такий самий, як робить клієнт через
`/api/v2/musicians/{slug}`.

### D11. Викатка

Гілка `feat/seo-server-meta` від `feat/seo-visuals` і PR на GitHub; мерджить користувач. CI (`.github/workflows/deploy.yml`) на PR не
запускається, лише на push у `main`, тому всі перевірки проганяються локально до відкриття PR: тести бекенда й web,
збірка, `infra/scripts/seo-smoke.sh http://127.0.0.1:4175` і `infra/scripts/seo-backend-down-check.sh` на
локальному стеку (`infra/scripts/local-up.sh --with-web`). Після деплою той самий smoke проти `https://nashi.now`.
Відкат — revert коміту, деплой-скрипт уже вміє rollback. Автодеплой з `main` працює, лише коли змінна репозиторію
`DEPLOY_ENABLED == 'true'` (`.github/workflows/deploy.yml:57`). PR несе й коміти `fix/e2e-windows-fixture-name` та
`feat/seo-visuals`, на яких стоїть гілка. Прев'ю в месенджерах кешуються на їхньому боці: після зміни чи зняття
музиканта вони оновлюються лише при повторному скануванні. Ручні кроки після деплою: sitemap у Google Search Console і
Bing Webmaster Tools, оновлення прев'ю в Telegram через @WebpageBot.

## Risks / Trade-offs

- [SSI `include virtual` не підставляє змінні, або `$request_uri` у підзапиті не той, що в головному] → перевіряється
  на стадії аудиту запуском `nginx:1.27-alpine` з чернеткою конфігу. Запасний варіант: `set $seo_path $request_uri`
  у зовнішніх location до `try_files`.
- [Vite при збірці видаляє HTML-коментарі з `index.html`, і SSI-директива зникає] → перевіряється на аудиті збіркою.
  Запасний варіант: вставляти директиву після збірки маленьким Vite-плагіном `transformIndexHtml`.
- [Видалений музикант лишається з кодом 200] → `noindex` у серверному HTML; Google виключає такі сторінки з індексу.
- [Додаткова затримка до 2 с на HTML, якщо бекенд повільний] → жорсткий таймаут; в нормі фрагмент — один пошук за
  індексованим slug.
- [Тексти у двох місцях (бекенд і web) розійдуться] → тест web порівнює їх і падає при розбіжності.
- [`og:image` з Wikimedia Commons може бути великим або недоступним] → месенджер просто не покаже картинку; на
  індексацію це не впливає.
- [Понад 50 тис. музикантів зламають один sitemap] → зараз 7,5 тис.; індекс sitemap — окрема зміна, коли знадобиться.
- [Автодеплой з `main` випустить зламаний nginx-конфіг у прод] → `nginx -t` на образі `nginx:1.27-alpine` з `--add-host backend:127.0.0.1` і smoke на локальному
  стеку до мерджу; healthcheck web-контейнера (`wget http://127.0.0.1/about`) не дасть деплою завершитися з мертвим nginx
  або зламаною location маршрутів.
- [Тексти клієнта для `about.intro` зв'язані з CI web] → правка копірайту `about.intro` без правки
  `contracts/seo/pages.uk.json` валить `seoCopy.test`; власник текстів має про це знати.

## Migration Plan

Міграцій даних немає. Порядок у коді: бекенд-ендпоінти → web (index.html, robots, клієнтські теги) → nginx. Картинки
прев'ю приходять з гілки `feat/seo-visuals`. Порядок важливий лише в межах одного деплою: усі три частини йдуть одним мерджем.

## Open Questions

Немає.

## Audit findings

- 2026-12-19 - [Blocker] база `feat/seo-visuals` не має власних комітів (`git log fix/e2e-windows-fixture-name..feat/seo-visuals` порожній; робота в `git status` як `??`/` M`) - fixed in plan (Task 0.0, коміт візуалів до відгалуження; потребує згоди користувача).
- 2026-12-19 - [Serious] бекенд — Spring Boot 4.1.2 і Jackson 3 (`backend/build.gradle:3`, `tools.jackson.databind.json.JsonMapper`), план казав Boot 3 / `ObjectMapper` - fixed in plan (1.1, 1.2, Tech Stack).
- 2026-12-19 - [Serious] тести web, що імпортують `backend/…`, ламають Docker-збірку web (`infra/web.Dockerfile:10-12` копіює лише `contracts` і `web`, `tsc -b` перевіряє `src` з тестами) - fixed in design D4 і plan 1.1/1.2/2.3 (тексти в `contracts/seo/`, вектори в `contracts/test-vectors/`).
- 2026-12-19 - [Serious] у route-locations не було `add_header Cache-Control "no-cache"` і `ssi_silent_errors`; D10 ставив `ssi_silent_errors` у location фрагмента - fixed in design D10 і plan 3.2.
- 2026-12-19 - [Serious] SSI-підзапит передає `Accept` клієнта; `Accept: application/json` дає 406 від `produces`, тіло потрапило б у `<head>` (`ProblemDetailsAdvice.java:48`) - fixed in design D10, plan 0.1 (перевірка 8), 3.1, 3.2.
- 2026-12-19 - [Serious] `return 301 /` з `absolute_redirect on` дає `Location: http://<host>/` без порту і без https - fixed in spec spa-route-status, design D10, plan 3.1/3.2.
- 2026-12-19 - [Serious] smoke «`/assets/nope.js` 404 без `<html`» хибний: стандартна сторінка 404 nginx містить `<html` - fixed in plan 3.1 (перевірка «без `id=\"root\"`»).
- 2026-12-19 - [Serious] тест текстів порівнював лише `DEFAULT_COPY`, а клієнт показує `overrides ?? defaults` (`web/src/core/i18n/copy.ts:70-74`) - fixed in design D4 і plan 2.3.
- 2026-12-19 - [Serious] «непорожнє» поле опису не визначене (клієнт зараз через `??`, `MusicianPage.tsx:22`) - fixed in spec seo-page-head і plan 1.3/2.3 (не порожнє після trim).
- 2026-12-19 - [Serious] `docker run -v "$PWD/…:/etc/…"` у Git Bash зламає MSYS-перетворення шляхів - fixed in plan (Verification, 0.1, 3.2: `MSYS_NO_PATHCONV=1`).
- 2026-12-19 - [Minor] обґрунтування D5 хибне: React 19 вставляє свій `<title>` перед серверним (`react-dom-client.development.js:23063-23068`, проба) - fixed in design D5; падіння навігації, яке бачив аудитор B, не підтвердилось (див. audit.md).
- 2026-12-19 - [Minor] таймаут фрагмента фактично до 4 с (connect + read по 2 с) - fixed in design D10 і plan 3.2 (1 с + 1 с).
- 2026-12-19 - [Minor] прототип 0.1 не повторював розкладку location з 3.2; неіснуючий upstream не дає nginx стартувати - fixed in plan 0.1.
- 2026-12-19 - [Minor] seed для smoke без `name`, `pin`, `origin.region`, `version` (`MusicianMapper.java:186-191`, `Artist.java:28`) - fixed in plan 3.1.
- 2026-12-19 - [Minor] JSON-LD місця можливий лише з піном (`MusicianMapper.java:186-189`) - fixed in spec seo-page-head.
- 2026-12-19 - [Minor] `SitemapControllerIT` без очищення спільної бази; `version()` + `xml()` — два запити - fixed in plan 1.5.
- 2026-12-19 - [Minor] повнороутерні тести в 2.2/2.3 без названих моків (прецедент `web/src/pages/MapPage.test.tsx:14-54`) - fixed in plan 2.2/2.3.
- 2026-12-19 - [Minor] пряме `/index.html` дає стандартну сторінку 404 nginx, а не оболонку - fixed in spec spa-route-status.
- 2026-12-19 - [Minor] `/og/` (каталог) дає 403, як уже `/assets/` і `/geo/` - accepted as a named deviation: каталоги збірки без індексу відповідають 403, адрес-сторінок там немає.
- 2026-12-19 - [Minor] 404-відповіді без `Cache-Control` (`add_header` без `always`) - accepted as a named deviation: spec цього не вимагає.
- 2026-12-19 - [Minor] `RouteError` (errorElement) — шоста поверхня без власного `<title>` - accepted as a named deviation: сторінка помилки рендерингу, не адреса для індексу.
- 2026-12-19 - [Minor] застарілі номери рядків у grilling «Facts», хибне «наявний репозиторій артистів» у proposal, неповний Impact, залишок og-default у Migration Plan, рядок `.gitignore` для `.work/` лише в старому checkout - fixed in grilling, proposal, design, plan 0.1.
