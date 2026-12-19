## Why

Технічний SEO-аудит nashi.now (2026-12-19) показав, що пошуковики й месенджери майже не бачать сайт. Будь-який URL
віддає ту саму порожню оболонку SPA з `<title>Наші</title>` і кодом 200: `robots.txt` і `sitemap.xml` теж повертають
HTML, невідомі адреси не дають 404, а 7 516 сторінок музикантів (`/m/:slug`) не мають ні серверних мета-тегів, ні
шляху, яким робот міг би їх знайти. Telegram, Facebook і Viber не виконують JS, тож прев'ю посилань на музиканта
порожні.

## What Changes

- nginx web-контейнера вставляє в `<head>` кожної сторінки SPA фрагмент, який формує бекенд (nginx SSI): `<title>`,
  `meta description`, `canonical`, `og:*`, `twitter:card`, `meta robots` і JSON-LD.
- Новий внутрішній ендпоінт бекенда для фрагмента `<head>` за шляхом сторінки (`/`, `/about`, `/suggest`,
  `/m/<slug>`, решта — «не знайдено»).
- Справжній `robots.txt` (статичний файл web) і `sitemap.xml` (генерує бекенд з опублікованих музикантів, з ETag).
- Шляхи поза маршрутами SPA отримують HTTP 404 замість 200. Невідомий або неопублікований музикант лишається з кодом
  200, але з `noindex`.
- Старі адреси першої версії (`/artists*`, `/events*`, `/news*`, `/radio*`, `/submit*`) отримують 301 на `/` або
  `/suggest`, щоб можливі проіндексовані сторінки V1 не стали 404.
- `/suggest` закривається від індексації (`noindex`) і не потрапляє в sitemap.
- Брендові картинки прев'ю з гілки `feat/seo-visuals` (`/og/og-default.jpg`, `/og/og-about.jpg`, `/og/og-suggest.jpg`)
  для статичних сторінок і запасна для музиканта без фото. Зміна будується поверх `feat/seo-visuals`.
- SPA прибирає серверні теги після першого переходу всередині застосунку, і кожна з п'яти сторінок (разом з `NotFoundPage`) сама ставить
  свій `<title>` і description. Зараз це робить лише сторінка музиканта.
- З `web/index.html` прибирається захардкоджений `<title>Наші</title>`.

## Capabilities

### New Capabilities

- `seo-page-head`: серверний фрагмент `<head>` для кожної сторінки SPA (тексти, OG, canonical, robots, JSON-LD) і
  передача керування заголовком клієнту після першої навігації.
- `seo-crawl-files`: `robots.txt` і `sitemap.xml` як справжні файли з правильними типами вмісту.
- `spa-route-status`: HTTP-код відповіді на маршрути SPA і на все, що маршрутом не є.

### Modified Capabilities

Немає. `openspec/specs/` порожня, бо проєкт щойно перейшов на OpenSpec. Попередні рішення живуть у
`docs/01-decisions.md` і `docs/02-contracts.md`.

## Impact

- **infra:** `infra/nginx/web.conf` (SSI, внутрішня location для фрагмента, `sitemap.xml`, білий список маршрутів, 404), нові
  `infra/scripts/seo-smoke.sh` і `infra/scripts/seo-smoke-seed.sh`.
  Зовнішній nginx сервера з TLS не змінюється.
- **backend:** новий пакет `com.nashi.seo` (фрагмент `<head>`, sitemap). Ендпоінти лежать поза `/api/v2` і не входять у
  публічний контракт `contracts/openapi.yaml`. Фрагмент читає музиканта через наявний `MusicianQueryService.details`, sitemap — проєкцією `MongoTemplate`.
- **contracts:** `contracts/seo/pages.uk.json` (тексти для бекенда й web), `contracts/test-vectors/shorten-description.json`.
- **web:** `web/index.html`, `web/src/app/seoHandover.ts`, `web/src/app/App.tsx`, `web/src/ui/layout/PageHead.tsx`, `web/static/robots.txt`, `web/vite.config.ts` (копіювання `robots.txt` у збірку), сторінки `MapPage`, `AboutPage`,
  `SuggestPage`, `MusicianPage`, `NotFoundPage`, копірайт у `web/src/core/i18n/defaults.uk.ts`.
- **Деплой:** `main` автоматично йде в продакшн. Робота ведеться в окремій гілці, мердж після smoke-перевірки на
  локальному стеку (`infra/scripts/local-up.sh --with-web`).
- **Ручні кроки після деплою:** подати sitemap у Google Search Console і Bing Webmaster Tools, оновити кеш прев'ю в
  Telegram через @WebpageBot.

## Non-goals

- Заголовки безпеки (HSTS, CSP та інші): окрема зміна `security-headers`.
- HTML-сторінка зі списком музикантів, на яку вели б звичайні посилання.
- Продуктивність карти (LCP, TBT головної).
- IndexNow.
- Справжній HTTP 404 для видаленого або неопублікованого музиканта. Він отримує 200 з `noindex`.
- Кешування фрагмента `<head>` на nginx чи бекенді.
- Зміни зовнішнього nginx (HTTP/2, TLS).
