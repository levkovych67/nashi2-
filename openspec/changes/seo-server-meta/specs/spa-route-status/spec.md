## ADDED Requirements

### Requirement: Маршрути SPA відповідають 200

nginx web SHALL відповідати 200 з оболонкою SPA на шляхи `/`, `/about`, `/suggest` і `/m/<сегмент>`, де `<сегмент>` —
один непорожній сегмент шляху. Кожен з цих шляхів SHALL прийматися і з кінцевим слешем. Невідомий або неопублікований
музикант (`/m/<slug>`) SHALL отримувати 200, а не 404.

#### Scenario: Сторінка музиканта

- **WHEN** `GET /m/andrii-bobyr`
- **THEN** відповідь 200, `Content-Type: text/html`

#### Scenario: Кінцевий слеш

- **WHEN** `GET /about/`
- **THEN** відповідь 200 з оболонкою SPA

#### Scenario: Неіснуючий музикант

- **WHEN** `GET /m/takoho-nemaie`
- **THEN** відповідь 200 з фрагментом «не знайдено» і `noindex`

### Requirement: Решта шляхів відповідають 404

Будь-який шлях, що не є маршрутом SPA, не є старою адресою V1, не є наявним статичним файлом збірки web і не належить
до `/api/`, `/assets/`, `/geo/`, `/sitemap.xml`, SHALL отримувати HTTP 404. Тіло такої відповіді SHALL бути оболонкою SPA з фрагментом
«не знайдено», щоб SPA показала сторінку `NotFoundPage`. Прямий запит `/index.html` SHALL теж отримувати 404 (тіло — стандартна сторінка 404
nginx, не оболонка): оболонка доступна лише через маршрути SPA.

#### Scenario: Довільний шлях

- **WHEN** `GET /this-page-does-not-exist-xyz`
- **THEN** відповідь 404, тіло — оболонка SPA з `<meta name="robots" content="noindex">`

#### Scenario: Вкладений шлях музиканта

- **WHEN** `GET /m/andrii-bobyr/extra`
- **THEN** відповідь 404

#### Scenario: Прямий запит оболонки

- **WHEN** `GET /index.html`
- **THEN** відповідь 404

#### Scenario: Неіснуючий службовий файл

- **WHEN** `GET /llms.txt`
- **THEN** відповідь 404

### Requirement: Старі адреси V1 перенаправляються

nginx web SHALL відповідати `301 Moved Permanently` на шляхи першої версії сайту: `/artists`, `/events`, `/news`,
`/radio` і будь-який шлях під ними (`/artists/<...>` тощо) — з `Location: /`; `/submit` і будь-який шлях під ним — з
`Location: /suggest`. `Location` SHALL бути відносним (саме `/` і `/suggest`), без схеми й хоста. Збіг SHALL бути по межі сегмента: `/artistsx` не перенаправляється і отримує 404.

#### Scenario: Сторінка артиста V1

- **WHEN** `GET /artists/okean-elzy`
- **THEN** відповідь 301 з `Location`, що веде на `/`

#### Scenario: Форма V1

- **WHEN** `GET /submit/artist`
- **THEN** відповідь 301 з `Location`, що веде на `/suggest`

#### Scenario: Схожий, але інший шлях

- **WHEN** `GET /artistsx`
- **THEN** відповідь 404

### Requirement: Статичні файли й кешування не змінюються

Наявні статичні файли збірки web, крім `index.html` (зокрема `robots.txt`, `og/og-default.jpg`), SHALL віддаватися з кодом 200 як файли, без
обробки SSI. Заголовки кешування SHALL лишитися такими: оболонка SPA — `Cache-Control: no-cache`, `/assets/` —
`public, max-age=31536000, immutable`, `/geo/` — `no-cache`. Відсутній файл у `/assets/` SHALL отримувати 404, як і зараз.

#### Scenario: Оболонка не кешується

- **WHEN** `GET /m/andrii-bobyr`
- **THEN** відповідь містить `Cache-Control: no-cache`

#### Scenario: Хешований асет

- **WHEN** `GET` будь-якого наявного файлу в `/assets/`
- **THEN** відповідь містить `Cache-Control: public, max-age=31536000, immutable`

#### Scenario: Картинка прев'ю

- **WHEN** `GET /og/og-default.jpg`
- **THEN** відповідь 200, `Content-Type: image/jpeg`
