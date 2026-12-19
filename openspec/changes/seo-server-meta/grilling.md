# Grilling: seo-server-meta

Verdict: PASS
Artifacts-Hash: 18d3901fd2644d2b

## Restated understanding

nginx web-контейнера через SSI вставляє в `<head>` кожної сторінки SPA фрагмент від нового внутрішнього ендпоінта
бекенда: title, description, canonical, `og:*`, `twitter:card`, robots і JSON-LD (`MusicGroup`/`Person`/`WebSite`).
Тексти `/`, `/about`, `/suggest` — про «митців» (D3a), `/suggest` з `noindex`. `og:image` — перше фото музиканта, а
для статичних сторінок і музиканта без фото — брендові `/og/*.jpg` з гілки `feat/seo-visuals` (D4a). Чотири маршрути SPA відповідають 200; невідомий або неопублікований музикант — 200 з
`noindex`; старі адреси V1 — 301 на `/` або `/suggest`; усе інше, включно з прямим `/index.html`, — 404 з оболонкою і
`noindex`. `robots.txt` статичний і дозволяє всім ботам, включно з AI; `sitemap.xml` генерує бекенд з усіх
опублікованих музикантів плюс `/` і `/about`, з ETag. Клієнт прибирає серверні теги після першої навігації, кожна з
п'яти сторінок ставить свій title; тексти у двох місцях звіряє тест. Збій бекенда — сторінка без фрагмента через 2 с.
Робота йде в гілці `feat/seo-server-meta` від `feat/seo-visuals` з PR; усі перевірки й smoke — локально до PR, бо CI на PR не запускається;
мерджить користувач.

## Decisions

### D1. Хто вставляє мета-теги в HTML
- Options: A — nginx SSI + фрагмент від бекенда / B — бекенд віддає всю сторінку `/m/*` / C — пререндер при збірці
- Recommended: A - бекенд не знає про асети, web не знає про дані; найменше рухомих частин
- Decided: A (user, стадія 1) - «беремо nginx SSI з фрагментом від бекенда»
- Depends on: none

### D2. Код відповіді для видаленого або неопублікованого музиканта
- Options: 200 + `noindex` / справжній 404 через склеювання оболонки з двох половин у nginx
- Recommended: 200 + `noindex` - Google приймає це для SPA; 404 подвоює складність nginx
- Decided: 200 + `noindex` (user, стадія 1, разом з вибором A; компроміс був названий у варіанті A)
- Depends on: D1

### D3. Тексти title і description для `/`, `/about`, `/suggest`; `/suggest` закрита від індексації
- Options: (а) запропоновані тексти + `/suggest` з noindex / (б) тексти + `/suggest` індексується / (в) свої тексти
- Recommended: (а) - тексти зібрані з наявного копірайту; форма не має цінності в пошуку
- Decided: (а) (user, стадія 1)
- Depends on: none

### D4. Картинка прев'ю `og:image`
- Options: (а) `images[0].url` + згенерована заглушка 1200×630 / (б) без картинки для сторінок без фото / (в) одна брендова картинка для всіх
- Recommended: (а) - прев'ю завжди з картинкою, фото музиканта впізнаваніше за логотип
- Decided: (а) (user, стадія 1)
- Depends on: none

### D5. Вміст sitemap.xml
- Options: (а) `/`, `/about`, усі `PUBLISHED`, включно без піна, `lastmod` = `updatedAt`, ETag / (б) лише з піном / (в) лише музиканти
- Recommended: (а) - сторінка музиканта без піна теж існує і має цінність
- Decided: (а) (user, стадія 1)
- Depends on: D3

### D6. Дизайн: компоненти, збої, тести, викатка (частини 1–3)
- Options: затвердити / змінити
- Recommended: затвердити
- Decided: затверджено (user, стадія 1): `data-seo` + прибирання після першої навігації, тексти у двох місцях під
  тестом, таймаут фрагмента 2 с з `ssi_silent_errors`, canonical без query і слеша без редиректів, smoke на
  локальному стеку до мерджу, назва `seo-server-meta`
- Depends on: D1–D5

### D7. Старі URL V1 (`/artists/:slug`, `/events`, `/news`, `/radio`, `/submit`)
- Options: (а) просто 404 / (б) 301: `/artists*`, `/events*`, `/news*`, `/radio*` → `/`, `/submit*` → `/suggest` / (в) не знаю → (б)
- Recommended: (а), якщо V1 жив на іншому домені; (б), якщо на nashi.now
- Decided: (в) → (б) (user) - невідомо, чи V1 був на nashi.now; 301 дешевий і нічого не ламає
- Depends on: D2 (404 для шляхів поза маршрутами SPA)

### D8. AI-краулери в robots.txt
- Options: (а) дозволити всім / (б) блок навчальних ботів (GPTBot, ClaudeBot, Google-Extended, CCBot, Bytespider) / (в) рішення замовника, поки (а)
- Recommended: (а) - тексти переважно з Вікіпедії під CC BY-SA; видимість в AI-асистентах корисна проєкту
- Decided: (а) (user)
- Depends on: none

### D9. Як робота потрапляє в `main`
- Options: (а) гілка `feat/seo-server-meta` + PR на GitHub, мерджить user / (б) локальна гілка, мерджить user / (в) агент мерджить і пушить сам
- Recommended: (а) - у проді нічого не змінюється без дії user, диф видно в PR
- Decided: (а) (user)
- Note: у запитанні було сказано, що CI проганяє перевірки на PR. Це неправда: `deploy.yml` запускається лише на push
  у `main` (див. факти). Перевірки бекенда, web і smoke проганяються локально до відкриття PR, їхні результати йдуть
  у чат. Окремий workflow для PR — поза обсягом цієї зміни.
- Depends on: none

### D3a. Повторний грілінг D3: «музикант» чи «митець» у SEO-текстах (після переходу на `origin/main`)
- Options: (а) «митці» для текстів про весь проєкт / (б) лишити «музикантів» / (в) свої тексти
- Recommended: (а) - інтерфейс в `origin/main` уже каже «митці» (`submit.title`, `about.intro`), дисциплін вісім
- Decided: (а) (user). Тексти: `/` «Наші — карта українських митців» / «Інтерактивна карта українських митців за
  місцем походження: музиканти, художники, актори, письменники та інші.»; `/about` «Про проєкт — Наші» / `about.intro`,
  обрізаний до 160; `/suggest` «Запропонувати митця — Наші» / «Додайте митця до карти України.» Підписи OG-картинок
  B і C теж «митці». Замінює тексти D3.
- Depends on: D3

### D4a. Повторний грілінг D4: брендові картинки прев'ю замість заглушки з логотипа
- Options: (а) `/` і «не знайдено» — `/og/og-default.jpg`, `/about` — `/og/og-about.jpg`, `/suggest` — `/og/og-suggest.jpg`, музикант — `images[0].url` або `/og/og-default.jpg`; зміна будується поверх `feat/seo-visuals` / (б) те саме + рамка D з ініціалами (окрема задача) / (в) лишити D4
- Recommended: (а) - брендові картинки вже зроблені задачею `docs/seo-visuals-agent-task.md`; рамка D потребує серверного рендеру карток
- Decided: (а) (user). Для трьох брендових картинок також `og:image:width` 1200, `og:image:height` 630, `og:image:alt`;
  для фото музиканта розмірів немає. Пункт D9 дизайну (генерація заглушки) прибирається.
- Depends on: D4, D3a

### D10. Healthcheck web на проді (з перспективного рев'ю, стадія 5b)
- Options: (а) healthcheck web у `infra/docker-compose.prod.yml` перевіряє `http://127.0.0.1/about` замість `/` / (б) healthcheck без змін, захист — smoke до мерджу і після деплою
- Recommended: (а) - зламана regex-location маршрутів лишає `/` зеленим, а 7,5 тис. сторінок музикантів дають 404; з `/about` healthcheck червоніє, і `deploy.sh` (`up --wait`) відкочує реліз; `/about` не потребує бази
- Decided: (а) (user, 2026-12-20)
- Depends on: D6, D9

## Facts looked up (not asked)

- CI не запускається на PR: `on: push: branches: [main]` і `workflow_dispatch` - `.github/workflows/deploy.yml:5-17`.
  Той самий workflow після перевірок деплоїть у прод з rollback на останній добрий тег (`infra/scripts/deploy.sh`).

- Бекенд знає адресу сайту - `backend/src/main/java/com/nashi/config/NashiProperties.java:14-25` (`siteBaseUrl`).
- Умовний GET з ETag уже є - `backend/src/main/java/com/nashi/api/ConditionalGet.java`, `Cache-Control: public, max-age=60`.
- Версія ETag карти рахується як SHA-256, перші 8 hex - `backend/src/main/java/com/nashi/map/MapService.java:120-137`.
- `ContractConformanceIT` порівнює лише операції зі списку `IMPLEMENTED_OPERATIONS` - `backend/src/test/java/com/nashi/ContractConformanceIT.java:43-48`.
- Rate-limit вмикається явно в контролерах, глобального фільтра немає - `LikeController.java:38` (`limiter.check(...)`).
- Усі контролери бекенда мапляться на `/api/v2/...` - `@RequestMapping` у `musician/`, `map/`, `filter/` тощо.
- `MusicianKind` має лише `PERSON` і `BAND` - `backend/src/main/java/com/nashi/artist/MusicianKind.java`.
- `MusicianDetails` має `summary`, `description`, `tagline`, `images[].url`, `origin.placeName`, `genres`, `links[].url`, `updatedAt` - `backend/src/main/java/com/nashi/musician/MusicianDetails.java`.
- Опубліковані артисти шукаються через `findBySlugAndStatus(slug, PUBLISHED)` - `MusicianQueryService.java:64-67`.
- Маршрути SPA: `/`, `/m/:slug`, `/suggest`, `/about`, `*` - `web/src/app/router.tsx`.
- Клієнтський `<title>` і description є лише в `MusicianPage` - `web/src/pages/MusicianPage.tsx:28-29`.
- Образ web — `nginx:1.27-alpine`, конфіг `infra/nginx/web.conf` копіюється як `default.conf` - `infra/web.Dockerfile`.
- Локальний стек з web-контейнером: `infra/scripts/local-up.sh --with-web`, web на `:4175`.
- Playwright уже в devDependencies web - `web/package.json` (`@playwright/test 1.59.1`).
- На проді: 7 516 опублікованих музикантів (`/api/v2/musicians` → `totalItems: 7516`), 6 594 піни.
- V1 мав маршрути `/artists/:slug`, `/events`, `/news`, `/radio`, `/submit` - `v1/frontend/src/app/router.tsx:30-114`;
  слаги V1 не збережені при міграції - `backend/src/main/java/com/nashi/migration/V1ArtistMapper.java:28-29`.

## Lessons from incidents.md applied

- none relevant: `openspec/incidents.md` порожній (проєкт щойно перейшов на lcd-spec).

## Open questions

- [x] Чи жив V1 на nashi.now з публічними URL `/artists/:slug`, які могли бути проіндексовані? -> невідомо; рішення D7: 301 на `/` і `/suggest`

## Re-stamps

- 2026-12-19 - артефакти звірені з `origin/main` (`18a7b4b`) замість застарілого локального `351e75a`: `/suggest` став
  дочірнім маршрутом карти, `robots.txt` і `/og/*.jpg` ідуть через `web/static/` + `viteStaticCopy` (бо `publicDir` у
  прод-збірці вимкнений), D9 переписано під брендові картинки. Нові рішення D3a і D4a погоджені з користувачем.
- 2026-12-19 - стадія 4: шлях сторінки йде бекенду заголовком `X-Seo-Path` замість `?path=` (query клієнта з `&`
  зламав би параметр). Рішення не змінилося, лише спосіб передачі.
- 2026-12-19 - стадія 4: `nginx -t` не додається в `infra/web.Dockerfile` (на етапі збірки хост `backend` не резолвиться);
  перевірка — `docker run … --add-host backend:127.0.0.1 nginx -t`. Рішень не змінює.
- 2026-12-19 - стадія 5 (аудит): виправлено факти й технічні деталі (Boot 4 / Jackson 3, тексти в `contracts/seo/`,
  nginx-директиви, номери рядків, обґрунтування D5). Рішення D1–D9, D3a, D4a не змінились; Task 0.0 (коміт візуалів)
  чекає згоди користувача.
- 2026-12-20 - стадія 5b (рев'ю тестувальника й програміста): нове рішення D10 (healthcheck на `/about`) погоджене з
  користувачем. Решта — уточнення без нових рішень: непередбачений виняток бекенда дає порожній фрагмент, а не «не
  знайдено» (так уже вимагав spec «Збій бекенда не ламає сторінку»); набір пробільних символів для trim і межа слова
  U+0020; поки музикант вантажиться, вкладка має заголовок «Наші»; `sitemap.xml` з явним `application/xml`; сценарії
  «бекенд мовчить» і «внутрішній шлях ззовні» в spec. Решту знахідок рев'ю прийнято за рекомендацією.
