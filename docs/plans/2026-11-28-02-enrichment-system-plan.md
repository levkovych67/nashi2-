# «Наші V2» — план 2: зміни в системі для збагачених профілів

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Дати системі місце для збагаченого профілю митця (повна біографія з джерелами, до 20 фото, музичних плеєрів, відео, робіт, проєктів, продуктів і посилань), захищене адмін-API, через яке локальний скрейпер (план 1) завантажує ці дані в production, і показ усього цього на сторінці музиканта.

**Architecture:** Збагачення зберігається окремим вкладеним полем `Artist.enrichment` і замінюється цілком при кожному експорті, тому імпорт з Вікіпедії, модерація й нічний `audio_resolve` його не переписують, а воно не переписує їх. Публічна відповідь `MusicianDetails` об'єднує дані Вікіпедії й збагачення в мапері. Три нові адмін-операції під `/api/v2/admin/enrichment/**` захищені bearer-токеном з `infra/.env`. Без токена вони вимкнені (404). Фото з вільною ліцензією backend сам завантажує й обробляє в S3, решта фото зберігається як посилання. Музика показується лише офіційними плеєрами сервісів (iframe після кліку), файли музики не зберігаються.

**Tech Stack:** OpenAPI 3.1 (`contracts/openapi.yaml`), Java 21 / Spring Boot 4 / Spring Data MongoDB / AWS SDK v2, React + Vite + Vitest, Testcontainers.

**Spec:** завдання «11-28 Завдання: локальний scraper і профілі митців» (вставлене користувачем у розмову 2026-11-28), уточнення користувача: «те що ми не можемо качати чи заборонено [не качаємо], а те що можемо зберігаємо; якщо фотографії завантажувати не можемо — зберігаємо посилання і використовуємо посилання; якщо інструментів на сайті для відображення нема — доімплементуємо». Нормативні: `docs/01-decisions.md`, `docs/02-contracts.md`, `contracts/openapi.yaml`. План 1 (`2026-11-28-01-enrichment-scraper-plan.md`) — споживач адмін-API.

## Рішення (зроблені виконавцем, записуються в `docs/01-decisions.md` у Task 7)

- **D-70 Збагачення окремим полем.** `Artist.enrichment` (nullable), замінюється цілком (`PUT`), знімається `DELETE`. Поля Вікіпедії (`summary`, `description`, `images`, `works`, `links`) не змінюються.
- **D-71 Об'єднання для публічної відповіді.**
  - `biography` — лише зі збагачення.
  - `images` — спочатку фото Вікіпедії (перше лишається портретом піна, ADR 0003), далі фото збагачення без дублів за `credit.sourceUrl`/`url`, разом ≤ 20.
  - `works`, `videos` — зі збагачення, якщо воно непорожнє, інакше як зараз.
  - `links` — об'єднання без дублів за нормалізованим URL, ≤ 20.
  - `music`, `projects`, `products` — зі збагачення.
- **D-72 Що зберігаємо, а що лише посилаємо.**
  - **Фото:** у S3 — лише з вільною ліцензією (CC0, Public domain, CC BY, CC BY-SA будь-якої версії) і лише з хостів з `nashi.enrichment.store-image-hosts` (за замовчуванням `upload.wikimedia.org`). Інші фото — посилання на оригінал (hotlink), обов'язково з `credit.sourceUrl`; браузер завантажує їх з `referrerPolicy="no-referrer"`, зламані ховаються (як зараз).
  - **Музика:** лише офіційні плеєри Spotify, Apple Music, Deezer, SoundCloud, Bandcamp; файлів не зберігаємо.
  - **Відео:** лише YouTube через `youtube-nocookie` (D-20 без змін).
- **D-73 ШІ-біографія.** Біографію пише Claude лише з фактів у джерелах. На сторінці вона позначена «Біографію склав штучний інтелект за джерелами нижче», зі списком джерел. Якщо текст спирається на Вікіпедію, показується ліцензія CC BY-SA 4.0 (D-52). Публікується без ручної модерації (як імпорт, D-53). Скрейпер не експортує профілі, які Claude позначив «потребує перевірки». Прибрати збагачення можна через `DELETE` (скрейпер, команда `remove`) або сховати артиста `/hide`.
- **D-74 Адмін-API.** Bearer-токен `NASHI_ADMIN_API_TOKEN` (≥ 32 символи). Порожній — операції `/admin/**` повертають 404, ніби їх немає. Неправильний — 401. Порівняння токена за постійний час. Тіло `PUT` ≤ 512 КБ.
- **D-75 Ліміт 20.** Кожен тип матеріалу в збагаченні ≤ 20 (валідація відхиляє більше). Абзаців біографії ≤ 30, кожен ≤ 2000 символів, разом ≤ 20 000.

## Global Constraints

- Contract-first (D-63): спочатку `contracts/openapi.yaml`, потім код. `contracts/tests/openapi.test.mjs`, `contracts/scripts/test/fixtures-match-openapi.test.mjs`, `backend/.../ContractConformanceIT.java` і `support/OpenApiContract.java` мають бути зеленими наприкінці кожної задачі, крім явно названого в задачі винятку.
- Стиль контракту: усі поля об'єкта перелічені в `required`, відсутність — `null` (як у наявних схемах); масиви — порожні, не `null`.
- Помилки — RFC 9457 з `code` і `errors[]` (D-64): `VALIDATION_FAILED` (400), `UNAUTHORIZED` (401), `NOT_FOUND` (404).
- Тексти для людей — українською; у `web/src/ui/**` жодних захардкожених текстів (ключі `copy.uk.json`) і кольорів (лише `--n-*`), D-68. Нові ключі додаються в `studio/handoff/copy.uk.json`, потім `npm run design:sync -w web`.
- Тести backend — JUnit 5 + Testcontainers (`support/MongoIT`), жодних живих мереж; HTTP-завантаження фото в тестах — з локального MockWebServer/`HttpServer` або підміненого клієнта.
- Секретів у репозиторії немає (D-66); токен лише в `infra/.env`.
- Web: iframe сторонніх сервісів — лише після кліку (як `YouTubeEmbed`), `src` будується з білого списку в `web/src/core/musician/embeds.ts`, ніколи не береться з даних як є.
- Бюджети бандла `npm run check:bundle -w web` не перевищувати.
- Коміти — Conventional Commits, закінчуються рядком `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Зламані посилання на фото й плеєри** (сайт видалив файл, ID застарів). Очікування: фото ховається без «битої» іконки, плеєр показує «Відкрити на <сервіс>», сторінка не ламається. Тест — у Task 5 (зламане зображення) і Task 6 (невалідний `externalId` не рендерить iframe).
2. **Повторний експорт того самого профілю.** Очікування: фото, вже збережені в S3, не завантажуються вдруге. Ключі фото, що зникли з нового збагачення, видаляються з S3. Тест — Task 4.
3. **Фото з вільною ліцензією, але з чужого хоста або понад 15 МБ / не зображення.** Очікування: не зберігається, повертається у `skippedImages` або стає посиланням, експорт решти не падає. Тест — Task 4.
4. **Збагачення артиста, якого сховали (`/hide`) або видалили між `sync` і `PUT`.** Очікування: 404 для неіснуючого, для HIDDEN — зберігається, але не показується (публічний API вже повертає 404). Тест — Task 3.
5. **Одночасна зміна артиста (нічний `audio_resolve`, лайки) під час `PUT`.** Очікування: `PUT` не губить `audio`/`likesCount` — оновлює лише `enrichment` через `$set` з повтором при конфлікті версії. Тест — Task 3.

---

## File Structure

```
contracts/openapi.yaml                                   — схеми Biography, MusicEmbed, Project, Product, admin-операції
contracts/tests/openapi.test.mjs                         — нові списки полів/схем/операцій
contracts/scripts/build-fixtures.mjs                     — порожні поля збагачення + демо-збагачення одного музиканта
contracts/fixtures/enrichment-demo.json                  — (нове) вхід для демо-збагачення
contracts/fixtures/musicians/*.json                      — перегенеровані
backend/src/main/java/com/nashi/enrichment/              — (новий пакет)
  ArtistEnrichment.java, Biography.java, BiographySource.java, MusicEmbed.java, MusicProvider.java,
  MusicEmbedKind.java, Project.java, Product.java, ProductKind.java          — модель (records/enums)
  MusicEmbedIds.java                                     — регулярні вирази externalId за провайдером
  AdminTokenInterceptor.java, AdminWebConfig.java        — bearer-авторизація /api/v2/admin/**
  EnrichmentAdminController.java                         — list / put / delete
  EnrichmentInput.java (+ вкладені records), EnrichmentResult.java, EnrichmentTarget.java
  EnrichmentValidator.java                               — ліміти 20, URL, ліцензії
  EnrichmentService.java                                 — застосування, $set з повтором
  EnrichmentImages.java                                  — завантаження/обробка/повторне використання/прибирання фото
  FreeLicense.java                                       — розпізнавання вільних ліцензій
backend/src/main/java/com/nashi/artist/Artist.java       — поле enrichment
backend/src/main/java/com/nashi/musician/MusicianDetails.java, MusicianMapper.java — нові поля й об'єднання
backend/src/main/java/com/nashi/config/NashiProperties.java — admin.apiToken, enrichment.storeImageHosts, enrichment.maxImageBytes
web/src/api/types.gen.ts                                 — перегенеровано
web/src/core/musician/embeds.ts (+ .test.ts)             — білий список URL плеєрів
web/src/ui/musician/BiographySection.tsx, MusicSection.tsx, MusicEmbed.tsx,
  ProjectsSection.tsx, ProductsSection.tsx               — нові секції
web/src/ui/musician/variants/EditorialPage.tsx, MaterialsSection.tsx — порядок секцій, тип роботи, «показати ще»
studio/handoff/copy.uk.json, web/src/design/copy.uk.json — нові тексти
infra/.env.example, infra/DEPLOY.md, docs/01-decisions.md, docs/02-contracts.md — документація
```

---

### Task 1: Контракт — публічні поля збагачення і фікстури

**Files:**
- Modify: `contracts/openapi.yaml`, `contracts/tests/openapi.test.mjs`, `contracts/scripts/build-fixtures.mjs`, `contracts/README.md`
- Create: `contracts/fixtures/enrichment-demo.json`
- Regenerate: `contracts/fixtures/musicians/*.json`, `web/src/api/types.gen.ts` (`npm run gen:api -w web`)

**Interfaces:**
- Produces (схеми OpenAPI, усі поля в `required`):
  - `Biography { paragraphs: string[] (1..30, кожен 1..2000), sources: BiographySource[] (0..20), license: string|null, aiModel: string|null, updatedAt: date-time }`
  - `BiographySource { title: string, url: uri }`
  - `MusicProvider` = `SPOTIFY | APPLE_MUSIC | DEEZER | SOUNDCLOUD | BANDCAMP`; `MusicEmbedKind` = `ARTIST | ALBUM | TRACK | PLAYLIST`
  - `MusicEmbed { provider: MusicProvider, kind: MusicEmbedKind, externalId: string (1..200), title: string|null, url: uri }`
  - `Project { name: string, role: string|null, years: string|null, url: uri|null, musicianSlug: string|null }`
  - `ProductKind` = `RELEASE | BOOK | MERCH | TICKETS | OTHER`; `Product { title: string, kind: ProductKind, year: integer|null, url: uri|null }`
  - `MusicianDetails` + `biography: Biography|null`, `projects: Project[] (≤20)`, `products: Product[] (≤20)`; `images`, `links` отримують `maxItems: 20`.
  - `Materials` + `music: MusicEmbed[] (≤20)`; `works`, `videos` — `maxItems: 20`.

- [ ] **Step 1: Тест контракту.** У `contracts/tests/openapi.test.mjs` додати нові імена схем у список (35-43), нові поля у точні списки полів `MusicianDetails` і `Materials` (180-192), перевірку nullability `biography`, `Biography.license`, `Biography.aiModel`, `Project.role/years/url/musicianSlug`, `Product.year/url`, `MusicEmbed.title`; тест `maxItems === 20` для `images`, `links`, `projects`, `products`, `Materials.works/videos/music`. Кількість операцій лишається 12.
- [ ] **Step 2:** `npm test -w contracts` → FAIL на нових очікуваннях.
- [ ] **Step 3: Схеми** в `openapi.yaml` за Interfaces. Описи українською, як сусідні.
- [ ] **Step 4: Фікстури.**
  - `build-fixtures.mjs` додає кожному музиканту `biography: null`, `projects: []`, `products: []`, `materials.music: []`.
  - Музикант, чий slug указаний у `enrichment-demo.json` (взяти наявний гурт із `contracts/fixtures/musicians/`), отримує демо-збагачення з цього файла:
    - біографія з 3 абзаців і 2 джерел, `license: "CC BY-SA 4.0"`, `aiModel: "claude-opus-5-5"`;
    - 5 плеєрів, по одному на кожного провайдера, з валідними за Task 2 `externalId`;
    - 3 проєкти, з них один з `musicianSlug` іншого фікстурного музиканта;
    - 2 продукти;
    - 2 додаткові фото, з них одне — посилання з `credit.sourceUrl`;
    - 3 відео.
  - Якщо `build-fixtures` потребує живих даних, допиши ці поля в наявні JSON окремим кроком скрипта (`--patch-only`), не звертаючись до мережі.
- [ ] **Step 5:** `npm test -w contracts` і `npm run lint:api` → PASS; `npm run gen:api -w web && npm run typecheck -w web && npm test -w web` → PASS (виправити типізовані тестові об'єкти, якщо typecheck вимагає нових полів).
- [ ] **Step 6: Commit** `feat(contracts): biography, music embeds, projects and products in musician details`.

Виняток з Global Constraints: `ContractConformanceIT` і тести `OpenApiContract` у backend червоні до кінця Task 2 (springdoc ще не має нових полів). Це очікувано, у звіті зазнач.

### Task 2: Backend — модель збагачення, публічна відповідь і об'єднання

**Files:**
- Create: `backend/src/main/java/com/nashi/enrichment/{ArtistEnrichment,Biography,BiographySource,MusicEmbed,MusicProvider,MusicEmbedKind,Project,Product,ProductKind,MusicEmbedIds}.java`
- Modify: `artist/Artist.java` (поле `private ArtistEnrichment enrichment;`), `musician/MusicianDetails.java`, `musician/MusicianMapper.java`
- Test: `backend/src/test/java/com/nashi/musician/MusicianMapperTest.java` (створити або доповнити), `enrichment/MusicEmbedIdsTest.java`, `musician/MusicianControllerIT.java`

**Interfaces:**
- Consumes: схеми Task 1.
- Produces:
  - `record ArtistEnrichment(String contentHash, String aiModel, Biography biography, List<ImageAsset> images, List<Work> works, List<Video> videos, List<MusicEmbed> music, List<Project> projects, List<Product> products, List<Link> links, Instant updatedAt)`
  - `record Biography(List<String> paragraphs, List<BiographySource> sources, String license, String aiModel, Instant updatedAt)`; `record BiographySource(String title, String url)`
  - `record MusicEmbed(MusicProvider provider, MusicEmbedKind kind, String externalId, String title, String url)`
  - `record Project(String name, String role, String years, String url, String musicianSlug)`; `record Product(String title, ProductKind kind, Integer year, String url)`
  - `final class MusicEmbedIds { static boolean isValid(MusicProvider p, MusicEmbedKind k, String externalId) }`. Правила (ті самі в web, Task 6):

    | Провайдер | Допустимі `kind` | Формат `externalId` |
    |---|---|---|
    | SPOTIFY | ARTIST, ALBUM, TRACK, PLAYLIST | `^[A-Za-z0-9]{22}$` |
    | DEEZER | ARTIST, ALBUM, TRACK, PLAYLIST | `^\d{1,12}$` |
    | APPLE_MUSIC | ALBUM | `^\d{1,12}$` |
    | APPLE_MUSIC | TRACK | `^\d{1,12}:\d{1,12}$` (albumId:trackId) |
    | APPLE_MUSIC | PLAYLIST | `^pl\.[A-Za-z0-9-]{1,64}$` |
    | SOUNDCLOUD | ARTIST | `^[a-z0-9_-]{1,64}$` |
    | SOUNDCLOUD | TRACK | `^[a-z0-9_-]{1,64}/[a-z0-9_-]{1,128}$` |
    | SOUNDCLOUD | PLAYLIST | `^[a-z0-9_-]{1,64}/sets/[a-z0-9_-]{1,128}$` |
    | BANDCAMP | ALBUM, TRACK | `^\d{1,12}$` |
  - `MusicianMapper.toDetails` об'єднує за D-71; константа `MusicianMapper.MAX_ITEMS = 20`.

- [ ] **Step 1: Тести мапера:**
  - `detailsWithoutEnrichmentKeepCurrentShape` — `biography == null`, `projects`, `products`, `materials.music` порожні, решта як раніше;
  - `enrichmentImagesFollowWikipediaPortraitWithoutDuplicates` — портрет перший, дубль за `sourceUrl` прибраний, ≤ 20;
  - `enrichmentWorksAndVideosReplaceWikipediaOnes`;
  - `emptyEnrichmentWorksFallBackToWikipedia`;
  - `linksAreUnionDeduplicatedByNormalizedUrlCappedAt20` — `https://x.com/a/` і `http://www.x.com/a` — один;
  - `storedEnrichmentImageUsesStoragePublicUrl` — для `ImageAsset` з `key`;
  - `invalidMusicEmbedIsDropped` — запис, що не проходить `MusicEmbedIds`, не потрапляє у відповідь.
- [ ] **Step 2:** `MusicEmbedIdsTest` — таблиця вище: по одному валідному й невалідному значенню на рядок, недопустима пара `APPLE_MUSIC/ARTIST` → false.
- [ ] **Step 3:** запустити, переконатися в FAIL; реалізувати records, `MusicEmbedIds`, поле `Artist.enrichment`, DTO і мапер.
- [ ] **Step 4:** `MusicianControllerIT`: артист зі збагаченням, записаним у Mongo, → `GET /musicians/{slug}` повертає `biography`, `projects`, `products`, `materials.music`; відповідь проходить `OpenApiContract`.
- [ ] **Step 5:** `./gradlew test` → PASS (включно з `ContractConformanceIT`).
- [ ] **Step 6: Commit** `feat(musician): show enrichment in musician details`.

### Task 3: Адмін-API — авторизація, список, запис і видалення збагачення

**Files:**
- Modify: `contracts/openapi.yaml`, `contracts/tests/openapi.test.mjs`, `backend/src/test/java/com/nashi/ContractConformanceIT.java` (`IMPLEMENTED_OPERATIONS` = 15), `config/NashiProperties.java`, `src/main/resources/application.properties`
- Create: `enrichment/{AdminTokenInterceptor,AdminWebConfig,EnrichmentAdminController,EnrichmentInput,EnrichmentResult,EnrichmentTarget,EnrichmentValidator,EnrichmentService,FreeLicense}.java`
- Test: `enrichment/EnrichmentAdminControllerIT.java`, `enrichment/EnrichmentValidatorTest.java`, `enrichment/FreeLicenseTest.java`

**Interfaces:**
- Consumes: Task 2 (модель і `MusicEmbedIds`).
- Produces (контракт; `securitySchemes.adminToken: {type: http, scheme: bearer}`, на трьох операціях `security: [{adminToken: []}]`, тег `admin`):
  - `GET /admin/enrichment/artists?page=0&size=500` (size 1..1000), operationId `listEnrichmentTargets` → `EnrichmentTargetsPage { items: EnrichmentTarget[], page, size, total }`, сортування за `id`.
    `EnrichmentTarget { id, slug, name, kind, status: PUBLISHED|HIDDEN, source: WIKIPEDIA|SUBMISSION|V1_MIGRATION, wikidataId: string|null, wikiTitle: string|null, dates: LifeDates, placeName: string|null, links: Link[], youtubeChannelUrl: string|null, enrichment: EnrichmentStamp|null }`; `EnrichmentStamp { contentHash: string, updatedAt: date-time }`.
  - `PUT /admin/enrichment/artists/{id}`, operationId `putArtistEnrichment`, тіло `EnrichmentInput` → 200 `EnrichmentResult`.
    `EnrichmentInput { contentHash: ^[0-9a-f]{64}$, aiModel: string|null, biography: BiographyInput|null, images: ImageInput[] ≤20, works: Work[] ≤20, videos: Video[] ≤20, music: MusicEmbed[] ≤20, projects: Project[] ≤20, products: Product[] ≤20, links: LinkInput[] ≤20 }`.
    `BiographyInput { paragraphs, sources, license }` (обмеження як у `Biography`). `ImageInput { url: https-uri, thumbUrl: https-uri|null, alt: string ≤200, credit: ImageCredit, store: boolean }`. `LinkInput { platform: LinkPlatform, url: uri }`.
    `EnrichmentResult { artistId, slug, storedImages: int, linkedImages: int, skippedImages: SkippedImage[], updatedAt }`; `SkippedImage { url, reason: NOT_FREE_LICENSE|HOST_NOT_ALLOWED|TOO_LARGE|NOT_AN_IMAGE|DOWNLOAD_FAILED }`.
  - `DELETE /admin/enrichment/artists/{id}`, operationId `deleteArtistEnrichment` → 204.
  - Відповіді помилок: 400 `VALIDATION_FAILED` з `errors[]` (поле + повідомлення), 401 `UNAUTHORIZED`, 404 `NOT_FOUND`.
  - Властивості: `nashi.admin.api-token` (env `NASHI_ADMIN_API_TOKEN`, порожній за замовчуванням), `nashi.enrichment.store-image-hosts` (за замовчуванням `upload.wikimedia.org`), `nashi.enrichment.max-image-bytes` (15728640), `nashi.enrichment.max-body-bytes` (524288).
  - `FreeLicense.isFree(String license)`: true для `CC0`, `CC0 1.0`, `Public domain`, `PD`, `PD-*`, `CC BY x.y`, `CC BY-SA x.y` (регістр і дефіси/пробіли не важливі); false для `CC BY-NC*`, `CC BY-ND*`, `All rights reserved`, null.
  - `EnrichmentService.apply(String artistId, EnrichmentInput in) → EnrichmentResult` у цій задачі зберігає **усі** фото як посилання (`store` ігнорується; Task 4 додає збереження). Запис — `$set enrichment` з умовою `version`, до 3 повторів на конфлікт; інші поля артиста не змінюються.

- [ ] **Step 1: Тести:**
  - `FreeLicenseTest` — перелік вище.
  - `EnrichmentValidatorTest`:
    - 21 елемент будь-якого типу → помилка з полем;
    - абзац 2001 символ;
    - сума абзаців понад 20 000;
    - `http://` у `ImageInput.url`;
    - невалідний `MusicEmbed` (за `MusicEmbedIds`);
    - `youtubeId` не `^[A-Za-z0-9_-]{11}$`;
    - `credit.sourceUrl` відсутній.
  - `EnrichmentAdminControllerIT`:
    - без токена в конфігурації → 404 на всіх трьох;
    - з токеном: без заголовка → 401, неправильний → 401;
    - list повертає HIDDEN і PUBLISHED, порожнє `enrichment` → `null`;
    - put → 200, повторний get list показує `contentHash`, публічний `GET /musicians/{slug}` показує біографію;
    - put не губить `audio` і `likesCount`, змінені іншим записом між читанням і записом;
    - put на неіснуючий id → 404;
    - тіло > 512 КБ → 400;
    - delete → 204, публічна відповідь без біографії;
    - відповіді проходять `OpenApiContract`.
- [ ] **Step 2:** запустити → FAIL.
- [ ] **Step 3: Контракт** (операції, схеми, security) і `openapi.test.mjs` (операцій рівно 15, нові схеми).
- [ ] **Step 4: Реалізація:**
  - interceptor на `/api/v2/admin/**`: 404 без токена в конфігурації; `MessageDigest.isEqual` на байтах SHA-256;
  - контролер, валідатор, сервіс;
  - `ContractConformanceIT.IMPLEMENTED_OPERATIONS` = 15.
  CORS не розширювати.
- [ ] **Step 5:** `npm test -w contracts`, `./gradlew test`, `npm run gen:api -w web && npm run typecheck -w web` → PASS.
- [ ] **Step 6: Commit** `feat(enrichment): admin API to list, put and delete artist enrichment`.

### Task 4: Збереження фото з вільною ліцензією в S3

**Files:**
- Create: `backend/src/main/java/com/nashi/enrichment/EnrichmentImages.java`
- Modify: `enrichment/EnrichmentService.java`
- Test: `enrichment/EnrichmentImagesIT.java` (MinIO з `MongoIT`, локальний HTTP-сервер для файлів)

**Interfaces:**
- Consumes: `media/ImageProcessor`, `media/FileStorage.put/delete/publicUrl`, `FreeLicense`, властивості Task 3.
- Produces: `EnrichmentImages.prepare(String artistId, List<ImageInput> inputs, List<ImageAsset> previous) → Prepared(List<ImageAsset> assets, int stored, int linked, List<SkippedImage> skipped, List<String> orphanKeys)`.
  - `store=true` і `FreeLicense.isFree(credit.license)` і host `url` ∈ `store-image-hosts` → завантажити (≤ `max-image-bytes`, тип за magic bytes), обробити `ImageProcessor` (1600 + мініатюра 400), ключі `artists/{artistId}/e-{sha256(credit.sourceUrl) перші 16 hex}.jpg` і `…-thumb.jpg`.
  - Якщо в `previous` вже є asset з тим самим `credit.sourceUrl` і ключем, його використати без завантаження.
  - `store=true`, але ліцензія не вільна або хост не дозволений → asset-посилання і `SkippedImage` з причиною `NOT_FREE_LICENSE` / `HOST_NOT_ALLOWED`.
  - Помилка завантаження, розмір або не зображення → фото пропускається повністю (`TOO_LARGE`, `NOT_AN_IMAGE`, `DOWNLOAD_FAILED`).
  - `store=false` → asset-посилання (`url`, `thumbUrl` або `url`).
  - `orphanKeys` — ключі з `previous`, яких немає в новому наборі. Сервіс видаляє їх з S3 **після** успішного `$set`.
  - Завантаження — послідовні, з User-Agent як у `PoliteWikiHttp`, таймаут 30 с.

- [ ] **Step 1: Тести** `EnrichmentImagesIT`:
  - вільне фото з дозволеного хоста (у тесті хост локального сервера додається у властивість) → у MinIO з'являються два ключі, `storedImages=1`;
  - повторний `PUT` з тим самим `sourceUrl` → сервер не отримав другого запиту;
  - `PUT` без цього фото → обидва ключі видалені;
  - `CC BY-NC` → посилання + `NOT_FREE_LICENSE`;
  - чужий хост → `HOST_NOT_ALLOWED`;
  - 16 МБ → `TOO_LARGE`;
  - HTML замість зображення → `NOT_AN_IMAGE`;
  - 404 → `DOWNLOAD_FAILED`, інші фото збережені.
- [ ] **Step 2:** FAIL → реалізація → `./gradlew test` PASS.
- [ ] **Step 3: Commit** `feat(enrichment): store freely licensed photos in storage, link the rest`.

### Task 5: Web — біографія, проєкти, продукти, роботи й відео

**Files:**
- Create: `web/src/ui/musician/BiographySection.tsx`, `ProjectsSection.tsx`, `ProductsSection.tsx`
- Modify: `web/src/ui/musician/variants/EditorialPage.tsx`, `MaterialsSection.tsx`, `musician.css`, `studio/handoff/copy.uk.json` → `npm run design:sync -w web`
- Test: `web/src/pages/MusicianPage.test.tsx`, `web/src/ui/musician/BiographySection.test.tsx`

**Interfaces:**
- Consumes: типи `MusicianDetails`, `Biography`, `Project`, `Product` з `types.gen.ts`; демо-фікстура Task 1.
- Produces:
  - `BiographySection({ biography: Biography })`:
    - абзаци;
    - примітка `musician.biography.aiNote` («Біографію склав штучний інтелект за джерелами нижче»), якщо `aiModel` не null;
    - список джерел (`ExternalLink`);
    - рядок ліцензії `musician.biography.license` («Текст доступний за ліцензією {license}»), якщо `license` не null.
  - `ProjectsSection({ projects })`: назва — `<Link to="/m/{musicianSlug}">`, якщо `musicianSlug`, інакше `ExternalLink` на `url`, інакше текст; далі роль і роки.
  - `ProductsSection({ products })`: назва (посилання, якщо `url`), підпис виду `musician.product.kind.{KIND}`, рік.
  - Порядок на `EditorialPage`: Header → Biography (якщо є; інакше нинішній абзац + `TextSourceNote`) → Gallery → Like → Origin → Music (Task 6) → Materials → Projects → Products → Links. Порожні секції не рендеряться.
  - `MaterialsSection`: біля роботи підпис типу `musician.work.type.{TYPE}`; відео — перші 4, далі кнопка `musician.videos.showMore` («Показати ще {count}»).
  - Нові ключі copy, українською:
    - `musician.biography.title`, `.aiNote`, `.sources`, `.license`;
    - `musician.projects.title`; `musician.products.title`, `musician.product.kind.*`;
    - `musician.work.type.*`; `musician.videos.showMore`;
    - `musician.music.title`, `.open`, `.load` — для Task 6.

- [ ] **Step 1: Тести.**
  - `MusicianPage.test.tsx` (демо-фікстура):
    - видно 3 абзаци, AI-примітку, 2 джерела й ліцензію;
    - проєкт з `musicianSlug` веде на `/m/<slug>`;
    - продукти з підписом виду;
    - відео: 4 і кнопка, після кліку всі.
  - Звичайна фікстура: біографії немає, видно попередній текст і `TextSourceNote`.
  - `BiographySection.test.tsx`: без `aiModel` немає примітки, без `license` немає рядка ліцензії.
- [ ] **Step 2:** FAIL → реалізація → `npm run typecheck -w web && npm test -w web && npm run build -w web && npm run check:bundle -w web` → PASS.
- [ ] **Step 3: Commit** `feat(web): biography, projects and products on the musician page`.

### Task 6: Web — музичні плеєри Spotify, Apple Music, Deezer, SoundCloud, Bandcamp

**Files:**
- Create: `web/src/core/musician/embeds.ts`, `embeds.test.ts`, `web/src/ui/musician/MusicSection.tsx`, `MusicEmbed.tsx`
- Modify: `EditorialPage.tsx` (секція Music), `musician.css`
- Test: `embeds.test.ts`, `web/src/pages/MusicianPage.test.tsx`

**Interfaces:**
- Consumes: `MusicEmbed` з `types.gen.ts`; правила `MusicEmbedIds` з Task 2 (переписати ту саму таблицю в TS).
- Produces:
  - `musicEmbedSrc(e: MusicEmbed): string | null` — `null`, якщо пара/ID невалідні. Інакше:

    | Провайдер | `src` |
    |---|---|
    | SPOTIFY | `https://open.spotify.com/embed/{artist\|album\|track\|playlist}/{id}` |
    | DEEZER ARTIST | `https://widget.deezer.com/widget/auto/artist/{id}/top_tracks` |
    | DEEZER ALBUM/TRACK/PLAYLIST | `https://widget.deezer.com/widget/auto/{album\|track\|playlist}/{id}` |
    | APPLE_MUSIC ALBUM | `https://embed.music.apple.com/ua/album/{albumId}` |
    | APPLE_MUSIC TRACK | `https://embed.music.apple.com/ua/album/{albumId}?i={trackId}` |
    | APPLE_MUSIC PLAYLIST | `https://embed.music.apple.com/ua/playlist/{id}` |
    | SOUNDCLOUD | `https://w.soundcloud.com/player/?url=` + `encodeURIComponent('https://soundcloud.com/' + id)` + `&auto_play=false&visual=false` |
    | BANDCAMP | `https://bandcamp.com/EmbeddedPlayer/{album\|track}={id}/size=large/tracklist=false/transparent=true/` |

  - `musicEmbedHeight(e): number`:
    - TRACK: Spotify 152, Deezer 150, Apple 175, SoundCloud 166, Bandcamp 120;
    - інші види: Spotify 352, Deezer 300, Apple 450, SoundCloud 450, Bandcamp 120.
  - `MusicEmbed({ embed })`:
    - до кліку — картка з назвою провайдера, `title` і кнопкою `musician.music.load`;
    - після кліку — `<iframe src=… height=… loading="lazy" allow="encrypted-media; clipboard-write" referrerPolicy="strict-origin-when-cross-origin" title=…>`;
    - завжди є посилання `musician.music.open` на `url`;
    - якщо `musicEmbedSrc` повертає null — лише посилання.
  - `MusicSection({ music })` — заголовок `musician.music.title` і список.

- [ ] **Step 1: Тести.**
  - `embeds.test.ts`: кожен рядок таблиці дає очікуваний `src`; невалідні ID (наприклад, `javascript:`, `../`, 21 символ для Spotify, `APPLE_MUSIC/ARTIST`) → null; SoundCloud URL закодований.
  - `MusicianPage.test.tsx`: до кліку на сторінці немає жодного iframe; після кліку на Spotify з'являється рівно один iframe з очікуваним `src`; невалідний embed показує лише посилання.
- [ ] **Step 2:** FAIL → реалізація → typecheck, test, build, `check:bundle` → PASS.
- [ ] **Step 3: Commit** `feat(web): music players from Spotify, Apple Music, Deezer, SoundCloud and Bandcamp`.

### Task 7: Конфігурація й документація

**Files:**
- Modify: `infra/.env.example`, `infra/DEPLOY.md`, `docs/01-decisions.md` (D-70…D-75 з розділу «Рішення» цього плану), `docs/02-contracts.md` (адмін-API, нові поля `MusicianDetails`, правила об'єднання), `README.md` (посилання на план 1)

- [ ] **Step 1:** `infra/.env.example`: блок «Адмін-API для скрейпера» з `NASHI_ADMIN_API_TOKEN=` (порожній — вимкнено; згенерувати `openssl rand -hex 32`), закоментовані `NASHI_ENRICHMENT_STORE_IMAGE_HOSTS`, `NASHI_ENRICHMENT_MAX_IMAGE_BYTES`.
- [ ] **Step 2:** `DEPLOY.md`: розділ «Збагачення профілів», що містить:
  - як увімкнути токен і перезапустити бекенд;
  - що адмін-API доступне ззовні лише з токеном;
  - що `client_max_body_size` nginx (1 МБ за замовчуванням) достатній;
  - як прибрати збагачення (`DELETE` або `/hide`).
- [ ] **Step 3:** `01-decisions.md`, `02-contracts.md` — рішення й опис API.
- [ ] **Step 4: Commit** `docs: enrichment decisions, admin API and deploy notes`.
