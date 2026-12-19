## ADDED Requirements

### Requirement: Серверний фрагмент `<head>` у першому HTML

Перша HTML-відповідь на кожен маршрут SPA (`/`, `/about`, `/suggest`, `/m/<slug>`) і на сторінку 404 SHALL містити в
`<head>` фрагмент, сформований бекендом, ще до виконання будь-якого JavaScript. Кожен тег фрагмента SHALL мати атрибут
`data-seo`. Фрагмент індексованої сторінки SHALL містити: `<title>`, `<meta name="description">`,
`<link rel="canonical">`, `og:title`, `og:description`, `og:url`, `og:type` (`website`), `og:image`, `og:site_name`
(«Наші»), `og:locale` (`uk_UA`), `twitter:card` (`summary_large_image`). Шаблон `web/index.html` SHALL NOT містити
власного `<title>`.

#### Scenario: Сторінка музиканта в сирому HTML

- **WHEN** клієнт без JavaScript робить `GET /m/andrii-bobyr`, а музикант `andrii-bobyr` опублікований
- **THEN** HTML-відповідь містить `<title data-seo>Андрій Бобир — Наші</title>`, `meta description`, canonical
  `https://nashi.now/m/andrii-bobyr`, усі перелічені `og:*` теги і `twitter:card`

#### Scenario: Шаблон без власного заголовка

- **WHEN** зібрати web (`npm run build -w web`) і відкрити `dist/index.html`
- **THEN** у файлі немає елемента `<title>` поза SSI-директивою фрагмента

### Requirement: Тексти статичних сторінок

Фрагмент SHALL використовувати такі тексти:

| Шлях | title | description |
|---|---|---|
| `/` | Наші — карта українських митців | Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші. |
| `/about` | Про проєкт — Наші | текст `about.intro` з `web/src/core/i18n/defaults.uk.ts`, обрізаний за правилом опису музиканта (не більше 160 символів, по межі слова, з `…`) |
| `/suggest` | Запропонувати митця — Наші | Додайте митця до карти України. |

#### Scenario: Головна

- **WHEN** `GET /`
- **THEN** фрагмент містить `<title data-seo>Наші — карта українських митців</title>` і description з таблиці

#### Scenario: Сторінка «Про проєкт»

- **WHEN** `GET /about`
- **THEN** фрагмент містить title «Про проєкт — Наші» і description з таблиці

### Requirement: Картинки прев'ю статичних сторінок

`og:image` SHALL бути абсолютним URL: для `/` і сторінки «не знайдено» — `/og/og-default.jpg`, для `/about` —
`/og/og-about.jpg`, для `/suggest` — `/og/og-suggest.jpg`. Коли `og:image` — одна з цих трьох картинок (зокрема
запасна для музиканта без фото), фрагмент SHALL також містити `og:image:width` `1200`, `og:image:height` `630` і
`og:image:alt` українською. Для фото музиканта ці три теги SHALL бути відсутні.

#### Scenario: Прев'ю сторінки «Про проєкт»

- **WHEN** `GET /about`
- **THEN** `og:image` дорівнює `https://nashi.now/og/og-about.jpg`, `og:image:width` — `1200`, `og:image:height` — `630`

#### Scenario: Фото музиканта без розмірів

- **WHEN** `GET /m/<slug>` для музиканта з фото
- **THEN** фрагмент не містить `og:image:width` і `og:image:height`

### Requirement: Мета-дані музиканта

Для опублікованого музиканта фрагмент SHALL мати title `{name} — Наші`. Description SHALL братися з першого непорожнього
поля `summary`, `description`, `tagline` (непорожнє — не `null` і не порожнє після обрізання пробільних символів: пробіл, табуляція, `\n`, `\r`, нерозривний пробіл U+00A0). Якщо всі три порожні, SHALL використовуватися description головної. Текст
довший за 160 символів SHALL обрізатися до 159 символів по межі слова й закінчуватися `…`; межею слова є лише звичайний пробіл U+0020, а нерозривний пробіл слово не розриває. Бекенд і клієнт SHALL обрізати однаково. `og:image` SHALL дорівнювати
`url` першого елемента `images`. Якщо зображень немає, SHALL використовуватися абсолютний URL `/og/og-default.jpg`.

#### Scenario: Довгий опис обрізається

- **WHEN** у музиканта `summary` довжиною 400 символів
- **THEN** `meta description` і `og:description` мають не більше 160 символів, закінчуються на `…` і не обривають слово
  посередині

#### Scenario: Музикант без опису

- **WHEN** у музиканта `summary`, `description` і `tagline` дорівнюють `null`
- **THEN** description фрагмента дорівнює description головної

#### Scenario: Музикант без фото

- **WHEN** у музиканта порожній список `images`
- **THEN** `og:image` дорівнює `https://nashi.now/og/og-default.jpg`

#### Scenario: Музикант з фото

- **WHEN** перший елемент `images` має `url` `https://nashi.now/s3/nashi-v2/artists/X/0.jpg`
- **THEN** `og:image` дорівнює цьому URL

### Requirement: Структуровані дані JSON-LD

Фрагмент індексованої сторінки музиканта SHALL містити `<script type="application/ld+json" data-seo>` з типом
`MusicGroup` для `kind = BAND` і `Person` для `kind = PERSON`. Об'єкт SHALL містити `name`, `url` (canonical),
`description` і, коли дані є: `image` (як `og:image`, без запасної картинки), `genre` (список `genres`), `sameAs`
(усі `links[].url`), місце походження з `origin.placeName` як `Place` (лише коли `origin` не `null`, тобто в артиста є пін) у полі `foundingLocation` для гурту або
`birthPlace` для людини. Фрагмент головної SHALL містити JSON-LD типу `WebSite` з `name` «Наші», `url` головної та
`inLanguage` `uk`. Сторінки `/about`, `/suggest` і «не знайдено» SHALL NOT містити JSON-LD.

#### Scenario: Гурт

- **WHEN** `GET /m/<slug>` для музиканта з `kind = BAND`, `origin.placeName = "Львів"` і двома посиланнями
- **THEN** JSON-LD має `"@type": "MusicGroup"`, `foundingLocation` з `"name": "Львів"` і `sameAs` з двома URL

#### Scenario: Людина без місця походження

- **WHEN** `GET /m/<slug>` для музиканта з `kind = PERSON` і `origin = null`
- **THEN** JSON-LD має `"@type": "Person"` і не має ключа `birthPlace`

### Requirement: Сторінки, закриті від індексації

Фрагмент для `/suggest` SHALL містити ті самі теги, що й фрагмент індексованої сторінки, крім canonical, і додатково
`<meta name="robots" content="noindex">`. `og:*` для `/suggest` лишаються, щоб посилання на форму мало прев'ю. Для
сторінки «не знайдено» фрагмент SHALL містити title «Сторінку не знайдено — Наші», description головної,
`<meta name="robots" content="noindex">`, `og:title`, `og:description`, `og:image` за правилом картинок прев'ю
статичних сторінок, `og:site_name`, `og:locale` і `twitter:card`, і SHALL NOT містити canonical, `og:url` і JSON-LD. Сторінкою «не знайдено» SHALL вважатися: slug,
якого немає серед опублікованих музикантів; slug, що не відповідає шаблону `^[a-z0-9-]{1,200}$`; будь-який шлях поза
маршрутами SPA.

#### Scenario: Форма пропозиції

- **WHEN** `GET /suggest`
- **THEN** фрагмент містить `noindex` і title «Запропонувати митця — Наші», canonical відсутній

#### Scenario: Неопублікований музикант

- **WHEN** `GET /m/<slug>` для музиканта зі статусом, відмінним від `PUBLISHED`
- **THEN** фрагмент містить `noindex` і title «Сторінку не знайдено — Наші», а ім'я музиканта у фрагменті відсутнє

#### Scenario: Slug з недопустимими символами

- **WHEN** `GET /m/%3Cscript%3E`
- **THEN** фрагмент «не знайдено» з `noindex`, бекенд не шукає такий slug у базі

### Requirement: Canonical URL

Canonical і `og:url` SHALL бути абсолютними: `nashi.site-base-url` плюс шлях сторінки без query-рядка і без кінцевого
слеша. Для головної canonical SHALL бути `<site-base-url>/`. Для музиканта шлях SHALL будуватися зі slug, збереженого в
базі.

#### Scenario: Query і кінцевий слеш

- **WHEN** `GET /about/?ref=tg`
- **THEN** canonical дорівнює `https://nashi.now/about`

#### Scenario: Deep link з карти

- **WHEN** `GET /?musician=andrii-bobyr`
- **THEN** canonical дорівнює `https://nashi.now/` і title дорівнює title головної

### Requirement: Екранування

Усі текстові значення у фрагменті SHALL бути HTML-екрановані (`&`, `<`, `>`, `"`, `'`). У JSON-LD кожен символ `<`
SHALL бути записаний як `\u003c`.

#### Scenario: Розмітка в описі з Вікіпедії

- **WHEN** `summary` музиканта містить `</script><script>alert(1)</script>`
- **THEN** у фрагменті немає жодного тега `<script>`, крім одного JSON-LD, а в ньому текст записаний з `\u003c`

### Requirement: Збій бекенда не ламає сторінку

Якщо бекенд не відповів на запит фрагмента за 2 секунди або повернув помилку, nginx SHALL віддати сторінку з тим самим
HTTP-кодом, що й без збою, без фрагмента і без тексту помилки SSI.

#### Scenario: Бекенд зупинений

- **WHEN** контейнер `backend` зупинений і клієнт робить `GET /about`
- **THEN** відповідь 200, тіло — оболонка SPA, у ній немає рядка `an error occurred while processing the directive`

#### Scenario: Бекенд мовчить

- **WHEN** бекенд приймає з'єднання, але не відповідає, і клієнт робить `GET /about` або `GET /xyz`
- **THEN** відповіді 200 і 404 відповідно надходять менш ніж за 2.5 секунди, без елементів `[data-seo]`

#### Scenario: Виняток у бекенді на існуючій сторінці

- **WHEN** побудова фрагмента для опублікованого музиканта кидає непередбачений виняток
- **THEN** сторінка віддається з кодом 200 без фрагмента; у ній немає `meta robots noindex` і заголовка «Сторінку не
  знайдено — Наші»

### Requirement: Ендпоінт фрагмента недоступний ззовні

Ендпоінт фрагмента SHALL бути доступний лише як внутрішній підзапит nginx. Прямий зовнішній запит до його шляху
SHALL отримувати 404.

#### Scenario: Зовнішній запит

- **WHEN** клієнт робить `GET /__seo/head`
- **THEN** відповідь 404

#### Scenario: Внутрішній шлях бекенда ззовні

- **WHEN** клієнт робить `GET /internal/seo/head`
- **THEN** відповідь 404 з оболонкою SPA, бекенд запиту не отримує

### Requirement: Клієнт перебирає заголовок після першої навігації

Під час першого завантаження SPA SHALL залишати теги `[data-seo]` без змін. Після першого переходу між маршрутами
всередині SPA клієнт SHALL видалити всі елементи `[data-seo]` з `<head>`. Кожна зі сторінок `MapPage`, `AboutPage`,
`SuggestPage`, `MusicianPage` і `NotFoundPage` SHALL сама рендерити `<title>` і `meta description` з тими самими
текстами, що й фрагмент бекенда. `SuggestPage` і `NotFoundPage` SHALL також рендерити `meta robots noindex`.

#### Scenario: Перехід з головної на музиканта

- **WHEN** користувач відкрив `/`, а потім перейшов на `/m/<slug>` всередині SPA
- **THEN** `document.title` дорівнює `{name} — Наші`, а в `<head>` немає елементів `[data-seo]`

#### Scenario: Перше завантаження

- **WHEN** користувач відкрив `/m/<slug>` напряму і JavaScript завантажився
- **THEN** серверні теги `[data-seo]` залишаються в `<head>`, доки не відбудеться перший перехід

#### Scenario: Музикант ще вантажиться після переходу

- **WHEN** користувач перейшов на `/m/<slug>` всередині SPA, а дані музиканта ще не прийшли або запит завершився
  помилкою, відмінною від 404
- **THEN** `document.title` дорівнює «Наші»

#### Scenario: Тексти клієнта й бекенда збігаються

- **WHEN** запускається тест web
- **THEN** title і description для `/`, `/about`, `/suggest`, які показує клієнт (`copy.uk.json` поверх
  `web/src/core/i18n/defaults.uk.ts`), дорівнюють значенням у `contracts/seo/pages.uk.json`
