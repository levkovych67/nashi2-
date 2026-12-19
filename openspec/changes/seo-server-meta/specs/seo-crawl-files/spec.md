## ADDED Requirements

### Requirement: robots.txt

`GET /robots.txt` SHALL повертати 200 з `Content-Type: text/plain` і вмістом, що дозволяє сканування всього сайту та
вказує sitemap:

```
User-agent: *
Allow: /

Sitemap: https://nashi.now/sitemap.xml
```

Файл SHALL лежати в `web/static/robots.txt` і копіюватися в корінь збірки web без змін (`web/public/` у прод-збірку не
потрапляє: `publicDir: mock ? 'public' : false` у `web/vite.config.ts`).

#### Scenario: Робот читає robots.txt

- **WHEN** `GET /robots.txt`
- **THEN** відповідь 200, `Content-Type` починається з `text/plain`, тіло містить рядок
  `Sitemap: https://nashi.now/sitemap.xml` і не містить `<html`

### Requirement: sitemap.xml

`GET /sitemap.xml` SHALL повертати 200 з `Content-Type: application/xml` і документом
`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`. Документ SHALL містити `<url>` для
`<site-base-url>/`, `<site-base-url>/about` і для кожного музиканта зі статусом `PUBLISHED`
(`<site-base-url>/m/<slug>`), незалежно від наявності піна на карті. `<lastmod>` музиканта SHALL дорівнювати даті
`updatedAt` у форматі `YYYY-MM-DD` (UTC). Якщо `updatedAt` порожній, `<lastmod>` SHALL бути відсутнім. Документ SHALL NOT
містити `/suggest` і музикантів з іншими статусами. Значення в документі SHALL бути XML-екрановані.

#### Scenario: Опубліковані й неопубліковані

- **WHEN** у базі три музиканти `PUBLISHED` і один у статусі, відмінному від `PUBLISHED`
- **THEN** sitemap містить рівно п'ять `<url>`: головну, `/about` і три сторінки музикантів

#### Scenario: lastmod

- **WHEN** у музиканта `updatedAt = 2026-11-28T11:55:56Z`
- **THEN** його `<url>` містить `<lastmod>2026-11-28</lastmod>`

#### Scenario: Тип вмісту

- **WHEN** `GET /sitemap.xml` через nginx web
- **THEN** `Content-Type` починається з `application/xml`, тіло починається з `<?xml`

### Requirement: Умовний GET для sitemap

Відповідь sitemap SHALL містити `ETag` і `Cache-Control: public, max-age=60` за правилами
`com.nashi.api.ConditionalGet`. Запит з `If-None-Match`, що збігається з поточним ETag, SHALL отримувати 304 без тіла.
ETag SHALL змінюватися, коли змінюється набір опублікованих музикантів або `updatedAt` будь-кого з них.

#### Scenario: Повторний запит

- **WHEN** клієнт повторює `GET /sitemap.xml` з `If-None-Match`, рівним ETag попередньої відповіді, і дані не змінювалися
- **THEN** відповідь 304 без тіла

#### Scenario: Новий опублікований музикант

- **WHEN** між двома запитами опубліковано ще одного музиканта
- **THEN** ETag другої відповіді відрізняється від першого
