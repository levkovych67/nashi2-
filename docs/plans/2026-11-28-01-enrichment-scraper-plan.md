# «Наші V2» — план 1: локальний скрейпер і профілі митців через Claude

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Локальна програма (не на production), яка для кожного митця з бази «Наших» збирає матеріали з дозволених джерел, з допомогою Claude складає повну біографію і відбирає до 20 матеріалів кожного типу, а потім експортує готовий профіль у production через адмін-API плану 2.

**Architecture:** Новий npm-воркспейс `scraper/` (TypeScript, Node 24, запуск `node src/cli.ts` без збірки). Конвеєр із п'яти етапів, кожен зберігає результат на диску в `scraper/.data/` і може запускатися окремо або повторно:

1. **sync** — список митців з адмін-API.
2. **collect** — збір з джерел у «пакет» митця.
3. **synthesize** — Claude пише біографію й відбирає матеріали; за замовчуванням через Message Batches.
4. **assemble** — детерміноване складання й перевірка `EnrichmentInput`.
5. **export** — `PUT` у production.

Ідентичність митця на сторонніх сервісах встановлюється лише за ідентифікаторами з Вікіданих, MusicBrainz або власних посилань митця, ніколи пошуком за іменем (D-20). Claude отримує тільки зібрані документи й кандидатів з ідентифікаторами. Медіа він може лише вибирати з кандидатів, вигадати URL не може.

**Tech Stack:** Node 24 (нативне виконання TypeScript), `@anthropic-ai/sdk` (Messages, `messages.parse` + `zodOutputFormat`, Message Batches, server-side fallbacks), `zod`, Vitest. Модель `claude-opus-5-5`, adaptive thinking, effort `medium` (налаштовується).

**Spec:** завдання «11-28 Завдання: локальний scraper і профілі митців» (вставлене користувачем 2026-11-28) з уточненнями користувача (див. план 2, розділ Spec). План 2 (`2026-11-28-02-enrichment-system-plan.md`) — **передумова**: адмін-API (`listEnrichmentTargets`, `putArtistEnrichment`, `deleteArtistEnrichment`) і схема `EnrichmentInput`.

## Відповіді на питання з завдання (рішення виконавця)

| # | Питання | Рішення |
|---|---|---|
| 1 | Виконавець | Ця команда (репозиторій `nashi2-`). |
| 2 | «Усі митці» | Усі артисти бази production зі статусом PUBLISHED. Список щоразу береться з `GET /admin/enrichment/artists`, HIDDEN пропускаються. |
| 3–4 | Джерела | Лише офіційні API й відкриті дані (D-52): Вікідані, Вікіпедія (uk, далі en), MusicBrainz, Wikimedia Commons, Deezer API, iTunes Lookup, YouTube RSS каналу, SoundCloud oEmbed, Spotify (ID з Вікіданих, без API), офіційний сайт митця (лише головна сторінка, з дотриманням robots.txt). Опційно — веб-дослідження Claude (`web_search`/`web_fetch`) для митців з малою кількістю джерел. Instagram, Facebook і TikTok не скрейпимо (умови сервісів і логін); посилання на них беремо з Вікіданих/MusicBrainz. |
| 5–7 | Ліміт 20 | Окремо для кожного типу: біографічні джерела, фото, роботи, музика (плеєри), відео, проєкти, продукти, посилання — кожного ≤ 20. «20 емпетрифарів» трактуємо як 20 музичних матеріалів. Їх показуємо офіційними плеєрами, бо MP3 чужих записів зберігати не можна. |
| 8–9 | Запуск | Вручну (`npm run scrape -- run`) і за розкладом через launchd на Mac: щотижня нові митці, щомісяця оновлення профілів старших за 90 днів. Приклад plist у `scraper/launchd/`. |
| 10 | Повторний запуск | Кожен етап повторюється лише тоді, коли змінився його вхід. collect — якщо кеш старший за 30 днів; synthesize — якщо змінився хеш пакета, версія промпту або модель; export — якщо хеш профілю відрізняється від того, що вже на сервері. Профіль на сервері замінюється цілком. Уже збережені фото повторно не завантажуються. |
| 11 | Модель | `claude-opus-5-5` (`SCRAPER_CLAUDE_MODEL`), effort `medium` (`SCRAPER_CLAUDE_EFFORT`). |
| 12 | Роль Claude | Перевіряє, що кожне джерело про того самого митця; пише біографію з посиланнями на документи; відбирає й упорядковує до 20 кандидатів кожного типу; формує проєкти й продукти з тексту джерел; пише підписи до фото; позначає «потребує перевірки». |
| 13 | Мова | Українська (D-03). |
| 14 | Ручне погодження | Ні, як для імпорту (D-53). Але профілі з `needsReview` не експортуються, доки їх не переглянуть: `report` показує список, `export --include-flagged` експортує їх. На сайті біографія позначена як складена ШІ, з джерелами. |
| 15 | Токен Claude | Власник проєкту. Береться з `ANTHROPIC_API_KEY` у `scraper/.env` (gitignored) або з профілю `ant auth login`. У коді його немає. |
| 16–17 | Формат експорту | JSON `EnrichmentInput` через `PUT /api/v2/admin/enrichment/artists/{id}` з bearer-токеном (план 2, Task 3). Локальна копія — `scraper/.data/out/<id>.json`. |
| 18 | Пріоритет і дедлайн | Не задані замовником. |
| 19 | Джерело й авторство | Так: у кожного фото є автор, ліцензія й `sourceUrl`; у біографії — список джерел; у музики й відео — посилання на сторінку сервісу. |
| 20 | Авторські права | Зберігаємо лише вільне (фото CC0/PD/CC BY/CC BY-SA з Commons) і власний текст біографії (похідний від Вікіпедії — під CC BY-SA). Решту лише посилаємо (фото) або вбудовуємо офіційними плеєрами (музика, відео). |

**Оцінка вартості Claude.** Ціни `claude-opus-5-5`: $4 за 1 млн вхідних токенів і $20 за 1 млн вихідних; Message Batches — мінус 50%. На митця в середньому ~15 тис. токенів на вході й ~6 тис. на виході разом із thinking. Це ≈ $0.18 звичайним запитом або ≈ $0.09 у batch. Для 4483 митців ≈ $400 у batch, з розкидом $250–700 залежно від обсягу джерел. Веб-дослідження додає до ~$0.5 на митця, тож воно вимкнене за замовчуванням. Перед створенням batch програма показує оцінку й вимагає `--yes`, якщо вона більша за `SCRAPER_CONFIRM_USD` (за замовчуванням 5).

## Global Constraints

- Скрейпер ніколи не запускається на production-сервері й не має доступу до production-бази; з production він спілкується лише через адмін-API.
- Секрети (`ANTHROPIC_API_KEY`, `NASHI_ADMIN_API_TOKEN`, опційно `DISCOGS_TOKEN`) — лише в `scraper/.env` (gitignored) або в оточенні. `scraper/.env.example` містить порожні значення.
- HTTP до сторонніх сервісів:
  - User-Agent `NashiScraper/1.0 (+https://nashi.now)` без особистої пошти;
  - на кожен хост запити послідовні, з мінімальним інтервалом (MusicBrainz 1100 мс, Вікімедіа 1000 мс, інші 300 мс);
  - повтор на 429/503 за `Retry-After` (до 3 разів);
  - таймаут 30 с, відповідь ≤ 5 МБ;
  - офіційні сайти — лише якщо `robots.txt` дозволяє шлях `/`.
- Ідентичність — лише за ID з Вікіданих, url-relations MusicBrainz або посилань самого митця. Пошуку за іменем немає (D-20).
- Claude не вигадує медіа:
  - фото, роботи, музика, відео й посилання в профілі — лише з кандидатів пакета (за `candidateId`);
  - продукти й проєкти без кандидата допускаються, лише якщо їхній `url` (коли він є) трапляється в пакеті;
  - кожен абзац біографії посилається на ≥ 1 документ пакета.
- Ліміти профілю — як у плані 2 (D-75): ≤ 20 кожного типу, абзаців ≤ 30 по ≤ 2000 символів, разом ≤ 20 000.
- Тести не ходять у мережу: записані відповіді в `scraper/test/fixtures/`, `fetch` і клієнт Anthropic підміняються.
- Код Claude — офіційний SDK `@anthropic-ai/sdk`, без сирого HTTP. Модель — рядок `claude-opus-5-5` без дати. Ніякого `budget_tokens`/`temperature`. У прямих запитах — server-side fallbacks (`betas: ["server-side-fallback-2026-07-01"]`, `fallbacks: "default"`); у batch вони недоступні, тож відмови (`stop_reason: "refusal"`) повторюються прямим запитом. Завжди перевіряти `stop_reason` перед читанням.
- Тексти для людей (вивід CLI, README) — українською; ідентифікатори — англійською.
- Коміти — Conventional Commits (`feat(scraper): …`), закінчуються `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Перерваний запуск** (Mac заснув, мережа впала, batch ще обробляється). Очікування: наступний `run` продовжує з того самого місця — не створює другий batch для тих самих митців і не платить двічі. Тест — Task 5 і Task 6.
2. **Сторонній сервіс повертає 404/порожньо або ID у Вікіданих застарів.** Очікування: джерело пропущено з причиною в `state`, решта джерел зібрана, митець не падає. Тест — Task 3 і Task 4.
3. **Claude повертає невалідний або неповний профіль** (невідомий `candidateId`, абзац без джерел, 25 фото, `refusal`, `max_tokens`). Очікування: невалідні елементи відкинуто, ліміти обрізано, біографія без жодного валідного абзацу → `null`. Refusal або обрізаний вивід → повтор прямим запитом, далі `needsReview`. Тест — Task 5 і Task 6.
4. **Джерело виявилося про іншу людину** (тезка в MusicBrainz, чужий сайт). Очікування: документ із вердиктом `DIFFERENT` і всі кандидати з того самого джерела в профіль не потрапляють. Тест — Task 6.
5. **Сервер відхилив профіль (400) або токен неправильний (401).** Очікування: для 400 помилки поля записуються в `state`, решта митців експортується; для 401 — зупинка з поясненням. Тест — Task 6.

---

## File Structure

```
scraper/
  package.json            — workspace "scraper": scripts scrape, test, typecheck
  tsconfig.json           — noEmit, allowImportingTsExtensions, erasableSyntaxOnly, strict
  .env.example            — ANTHROPIC_API_KEY, NASHI_API_BASE, NASHI_ADMIN_API_TOKEN, SCRAPER_CLAUDE_MODEL, SCRAPER_CLAUDE_EFFORT, SCRAPER_DATA_DIR, SCRAPER_CONFIRM_USD, DISCOGS_TOKEN
  README.md               — запуск, етапи, розклад, вартість, що зберігається
  launchd/now.nashi.scraper.weekly.plist.example, now.nashi.scraper.monthly.plist.example
  src/
    cli.ts                — команди: sync | collect | synthesize | assemble | export | run | status | report | remove
    config.ts             — process.loadEnvFile + zod-валідація
    log.ts                — короткий вивід українською
    http/polite.ts        — politeFetch: UA, інтервали за хостом, Retry-After, таймаут, ліміт байтів
    http/cache.ts         — дисковий кеш відповідей з TTL
    http/robots.ts        — перевірка robots.txt
    store/state.ts        — стан митця: .data/state/<id>.json
    store/files.ts        — атомарний запис JSON
    backend/client.ts     — адмін-API: listTargets, putEnrichment, deleteEnrichment
    backend/types.ts      — EnrichmentTarget, EnrichmentInput (як у контракті плану 2)
    sources/types.ts      — ArtistBundle, SourceDocument, кандидати
    sources/ids.ts        — витяг ID з посилань митця (Spotify, YouTube, SoundCloud, Deezer, Apple, Bandcamp, MusicBrainz)
    sources/wikidata.ts, wikipedia.ts, musicbrainz.ts, commons.ts,
            deezer.ts, itunes.ts, youtube.ts, soundcloud.ts, spotify.ts, website.ts
    collect/collect.ts    — оркестрація джерел → ArtistBundle
    claude/schema.ts      — ProfileDraft (zod)
    claude/prompt.ts      — PROMPT_VERSION, системний промпт, побудова повідомлення з пакета
    claude/direct.ts      — прямий запит (fallbacks), розбір і перевірка
    claude/batch.ts       — створення batch, збереження id, опитування, збирання результатів
    claude/cost.ts        — оцінка вартості до запуску й підсумок за usage
    claude/research.ts    — опційне веб-дослідження (web_search/web_fetch)
    assemble/assemble.ts  — ProfileDraft + ArtistBundle → EnrichmentInput + contentHash
    export/export.ts      — порівняння хешу, PUT, запис результату
    report.ts             — зведення й список needsReview
  test/                   — *.test.ts + fixtures/
.gitignore                — /scraper/.data/, /scraper/.env
package.json (корінь)     — "scraper" у workspaces
.github/workflows/deploy.yml — у job web: npm run typecheck -w scraper, npm test -w scraper
```

### Дані на диску (`SCRAPER_DATA_DIR`, за замовчуванням `scraper/.data/`)

- `targets.json` — останній список митців (sync).
- `cache/<host>/<sha1(url)>.json` — відповіді джерел.
- `bundles/<id>.json`, `drafts/<id>.json`, `out/<id>.json` — результати етапів.
- `batches.json` — `[{ batchId, createdAt, artistIds, model, promptVersion, status }]`.
- `state/<id>.json` — `{ id, slug, collect: {at, bundleHash, errors[]}, synthesize: {at, bundleHash, promptVersion, model, batchId?, status, usage?}, export: {at, contentHash, status, errors[]} }`.

---

### Task 1: Каркас воркспейсу, конфіг, ввічливий HTTP, кеш, стан

**Files:**
- Create: `scraper/package.json`, `tsconfig.json`, `.env.example`, `src/cli.ts`, `src/config.ts`, `src/log.ts`, `src/http/polite.ts`, `src/http/cache.ts`, `src/http/robots.ts`, `src/store/state.ts`, `src/store/files.ts`, `test/polite.test.ts`, `test/cache.test.ts`, `test/robots.test.ts`, `test/state.test.ts`, `test/config.test.ts`
- Modify: корінь `package.json` (workspaces), `.gitignore`, `.github/workflows/deploy.yml` (job `web`: `npm run typecheck -w scraper` і `npm test -w scraper` після `npm ci`)

**Interfaces:**
- Produces:
  - `loadConfig(env = process.env): Config`. Config: `{ apiBase: string; adminToken: string | null; anthropicApiKey: string | null; model: string; effort: "low"|"medium"|"high"|"xhigh"|"max"; dataDir: string; confirmUsd: number; discogsToken: string | null }`.
    - Значення за замовчуванням: `apiBase` `https://nashi.now/api/v2`, `model` `claude-opus-5-5`, `effort` `medium`, `dataDir` `<scraper>/.data`, `confirmUsd` 5.
    - `scraper/.env` читається через `process.loadEnvFile`, якщо файл існує.
  - `politeFetch(url: string, opts?: { accept?: string; maxBytes?: number; fetchImpl?: typeof fetch; now?: () => number; sleep?: (ms) => Promise<void> }): Promise<PoliteResponse>`, `PoliteResponse { status: number; url: string; contentType: string | null; body: string }`. Інтервали за хостом (`musicbrainz.org` 1100, `*.wikimedia.org`/`*.wikipedia.org`/`www.wikidata.org` 1000, решта 300 мс), Retry-After, 3 повтори, таймаут 30 с, `maxBytes` за замовчуванням 5 МБ (перевищення → помилка `TOO_LARGE`).
  - `cachedJson<T>(url, ttlDays, opts?) : Promise<{ status: number; data: T | null }>` поверх `politeFetch`; 404 теж кешується (щоб не питати знову).
  - `robotsAllows(siteUrl: string, path = "/"): Promise<boolean>` — простий розбір `User-agent: *` / `NashiScraper` і `Disallow`.
  - `readState(id)`, `writeState(state)`, `writeJsonAtomic(path, value)` (запис у тимчасовий файл + rename).
  - CLI: `node src/cli.ts <command> [--limit N] [--ids a,b] [--force] [--dry-run] [--yes]`; у цій задачі працює `status` (кількість стейтів за етапами), інші команди друкують «ще не реалізовано».

- [ ] **Step 1: Тести:**
  - `polite.test.ts` — два запити на один хост чекають інтервал (фейкові `now/sleep`); 429 з `Retry-After: 2` → пауза 2000 мс і повтор; 3 невдалі повтори → помилка; перевищення `maxBytes` → `TOO_LARGE`; заголовок User-Agent.
  - `cache.test.ts` — другий виклик не йде в мережу; прострочений TTL іде.
  - `robots.test.ts` — `Disallow: /` для `*` → false; лише для іншого агента → true; немає robots.txt (404) → true.
  - `state.test.ts` — атомарний запис і читання.
  - `config.test.ts` — значення за замовчуванням; невалідний `SCRAPER_CLAUDE_EFFORT` → зрозуміла помилка.
- [ ] **Step 2:** FAIL → реалізація → `npm test -w scraper && npm run typecheck -w scraper` → PASS. Залежності: `@anthropic-ai/sdk` (остання), `zod` (версія, яку підтримує `@anthropic-ai/sdk/helpers/zod` — перевірити peerDependencies), dev `vitest`, `typescript`.
- [ ] **Step 3: Commit** `feat(scraper): workspace, config, polite HTTP with cache and robots, state store`.

### Task 2: Клієнт адмін-API і етап `sync`

**Files:**
- Create: `scraper/src/backend/client.ts`, `src/backend/types.ts`, `test/backend.test.ts`
- Modify: `src/cli.ts` (команда `sync`)

**Interfaces:**
- Consumes: контракт адмін-API плану 2 (Task 3): `EnrichmentTarget`, `EnrichmentTargetsPage`, `EnrichmentInput`, `EnrichmentResult`.
- Produces:
  - `class NashiAdminClient(apiBase, token, fetchImpl = fetch)`:
    - `listTargets(): Promise<EnrichmentTarget[]>` — усі сторінки по 500;
    - `putEnrichment(id, input): Promise<EnrichmentResult>`;
    - `deleteEnrichment(id): Promise<void>`.
  - Помилки — `AdminApiError { status, code, fieldErrors: {field, message}[] }`. 401 → повідомлення «Неправильний NASHI_ADMIN_API_TOKEN». 404 на list → «Адмін-API вимкнене на сервері: задайте NASHI_ADMIN_API_TOKEN в infra/.env».
  - `sync`: зберігає `targets.json` (без HIDDEN) і друкує кількість (усього, без збагачення, зі збагаченням старшим за 90 днів).

- [ ] **Step 1: Тести** (фейковий `fetch`): посторінкове читання (2 сторінки); bearer-заголовок; 401 і 404 дають зрозумілі помилки; 400 розбирає `errors[]`; `sync` пропускає HIDDEN.
- [ ] **Step 2:** FAIL → реалізація → PASS.
- [ ] **Step 3: Commit** `feat(scraper): admin API client and sync`.

### Task 3: Джерела — Вікідані, Вікіпедія, MusicBrainz, Commons

**Files:**
- Create: `scraper/src/sources/types.ts`, `ids.ts`, `wikidata.ts`, `wikipedia.ts`, `musicbrainz.ts`, `commons.ts`, `test/sources-wiki.test.ts`, `test/ids.test.ts`, `test/fixtures/{wikidata,wikipedia,musicbrainz,commons}/…` (записані реальні відповіді для 2 митців: гурт з багатьма ID і історичний виконавець лише з Вікіпедією)

**Interfaces:**
- Produces (`sources/types.ts`):
  - `SourceDocument { id: string; kind: "WIKIPEDIA"|"MUSICBRAINZ"|"WEBSITE"|"DEEZER"|"ITUNES"|"RESEARCH"; title: string; url: string; lang: string|null; license: string|null; text: string }`. `id` стабільний, наприклад `wp-uk`, `mb`, `site`; текст ≤ 30 000 символів.
  - `PhotoCandidate { id; url; thumbUrl: string|null; credit: {author: string|null; license: string|null; licenseUrl: string|null; sourceUrl: string}; storeAllowed: boolean; origin: "COMMONS"|"WEBSITE"|"DEEZER"; sourceId: string }`.
  - `WorkCandidate { id; title; year: number|null; type: "ALBUM"|"SINGLE"|"SONG"|"COMPOSITION"|"OTHER"; url: string|null; sourceId }`.
  - `MusicCandidate { id; provider; kind; externalId; title: string|null; url; sourceId }` (як `MusicEmbed` плану 2).
  - `VideoCandidate { id; youtubeId; title; publishedAt: string|null; sourceId }`.
  - `ProjectCandidate { id; name; role: string|null; years: string|null; url: string|null; wikidataId: string|null; sourceId }`.
  - `LinkCandidate { id; platform; url; sourceId }`.
  - `ArtistBundle { artist: EnrichmentTarget; collectedAt; documents: SourceDocument[]; candidates: { photos; works; music; videos; projects; links }; externalIds: ExternalIds; errors: {source, message}[] }`.
  - `ExternalIds { wikidata?; musicbrainz?; deezer?; apple?; spotify?; youtubeChannel?; soundcloud?; bandcamp?; discogs?; commonsCategory?; website? }`.
- `ids.ts`: `idsFromLinks(links: {platform, url}[]): Partial<ExternalIds>` — розбір URL Spotify artist, YouTube `/channel/UC…`, SoundCloud user, Deezer artist, Apple Music artist, Bandcamp subdomain, MusicBrainz artist. Потрібен для митців без Вікіданих (заявки з форми).
- `wikidataIds(qid): Promise<ExternalIds & { image?: string; members: {qid, name}[]; memberOf: {qid, name}[] }>`.
  - Властивості: P434, P2722, P2850, P1902, P2397, P3040, P3283, P1953, P373, P18, P856.
  - Учасники й гурти: P527, P463, P361. Мітки береться через `wbgetentities` uk→en.
- `wikipediaDocument(title, lang)`: повний текст статті (`action=query&prop=extracts&explaintext`), мова uk, далі en, ліцензія `CC BY-SA 4.0` → `SourceDocument`.
- `musicbrainzData(mbid)`:
  - url-relations → посилання;
  - artist-rels member of / members → проєкти;
  - release-groups (Album/Single, ≤ 40) → роботи;
  - annotation/disambiguation → документ `mb`.
- `commonsPhotos(category?, p18?)`: файли-зображення категорії (≤ 50) + P18, `imageinfo` з `extmetadata` (Artist, LicenseShortName, LicenseUrl), `iiurlwidth=1600` та 400. Наслідок: `storeAllowed = true` лише для вільних ліцензій (та сама логіка, що `FreeLicense` плану 2).

- [ ] **Step 1: Тести** на записаних відповідях:
  - ID гурту з Вікіданих;
  - учасники як проєкти;
  - текст Вікіпедії укр. мовою й fallback на en;
  - release-groups → роботи з роками;
  - фото Commons з автором, ліцензією і `storeAllowed`; `CC BY-NC` → `storeAllowed=false`;
  - 404 Вікіданих → помилка в `errors`, без винятку;
  - `idsFromLinks` для кожної платформи і для сміття.
- [ ] **Step 2:** FAIL → реалізація → PASS.
- [ ] **Step 3: Commit** `feat(scraper): Wikidata, Wikipedia, MusicBrainz and Commons sources`.

### Task 4: Джерела — Deezer, iTunes, YouTube, SoundCloud, Spotify, сайт; етап `collect`

**Files:**
- Create: `scraper/src/sources/deezer.ts`, `itunes.ts`, `youtube.ts`, `soundcloud.ts`, `spotify.ts`, `website.ts`, `src/collect/collect.ts`, `test/sources-music.test.ts`, `test/collect.test.ts`, `test/fixtures/{deezer,itunes,youtube,soundcloud,website}/…`
- Modify: `src/cli.ts` (`collect`)

**Interfaces:**
- Consumes: Task 3.
- Produces:
  - `deezerData(artistId)`:
    - артист → `MusicCandidate` ARTIST;
    - top 20 → TRACK;
    - альбоми ≤ 20 → ALBUM і `WorkCandidate`;
    - `picture_xl` → `PhotoCandidate` (origin DEEZER, `storeAllowed=false`, credit author `Deezer`, sourceUrl — сторінка артиста).
  - `itunesData(artistId)`: lookup `entity=album` і `entity=song` (country `ua`, потім `us`) → `MusicCandidate` ALBUM (`externalId` = collectionId) і TRACK (`externalId` = `collectionId:trackId`), `WorkCandidate`.
  - `youtubeData(channelId)`: RSS `https://www.youtube.com/feeds/videos.xml?channel_id=…` → ≤ 15 `VideoCandidate`. `#shorts` у назві відкидаються.
  - `soundcloudData(user)`: oEmbed `https://soundcloud.com/oembed?format=json&url=https://soundcloud.com/<user>`. 200 → `MusicCandidate` ARTIST з `title`, інакше нічого.
  - `spotifyData(artistId)` → `MusicCandidate` ARTIST без мережі.
  - `websiteData(url)`: лише якщо `robotsAllows`. Головна сторінка HTML ≤ 2 МБ → `SourceDocument` `site` (title, meta description, видимий текст без script/style/nav, ≤ 30 000 символів) + `og:image` як `PhotoCandidate` (origin WEBSITE, `storeAllowed=false`, credit author — назва сайту).
  - `collect(target, opts): Promise<ArtistBundle>`:
    1. ID з `wikidataIds` (якщо є `wikidataId`) і `idsFromLinks(target.links)`; при конфлікті перемагає Вікідані, а MusicBrainz url-rels доповнює відсутні.
    2. Джерела по черзі, помилка одного не зупиняє інші.
    3. `ProjectCandidate.wikidataId` збігається з артистом із `targets.json` → у пакет іде його `slug` (для `musicianSlug`).
    4. Дублікати кандидатів за URL/ID прибираються.
    5. Результат — `bundles/<id>.json`; у стан пишеться `bundleHash` = sha256 від JSON без `collectedAt`.
  - CLI `collect [--limit N] [--ids …] [--force]`: обробляє митців без пакета або з пакетом старшим за 30 днів.

- [ ] **Step 1: Тести** на записаних відповідях:
  - кожне джерело дає очікуваних кандидатів;
  - `robots.txt` із `Disallow: /` → сайт не завантажується;
  - `collect` для гурту з усіма ID;
  - `collect` для митця лише з посиланнями (без Вікіданих) — ID з `idsFromLinks`;
  - падіння одного джерела → `errors` і решта кандидатів;
  - `musicianSlug` проєкту з `targets.json`;
  - однаковий вхід → той самий `bundleHash`.
- [ ] **Step 2:** FAIL → реалізація → PASS.
- [ ] **Step 3: Commit** `feat(scraper): music, video and website sources, collect stage`.

### Task 5: Claude — схема профілю, промпт, прямий режим і batch

**Files:**
- Create: `scraper/src/claude/schema.ts`, `prompt.ts`, `direct.ts`, `batch.ts`, `cost.ts`, `test/claude.test.ts`, `test/batch.test.ts`
- Modify: `src/cli.ts` (`synthesize`)

**Interfaces:**
- Consumes: `ArtistBundle` (Task 4), `Config` (Task 1).
- Produces:
  - `ProfileDraft` (zod; також JSON-схема для `output_config.format` через `zodOutputFormat`):
    ```
    {
      sourceChecks: { documentId: string; verdict: "SAME" | "DIFFERENT" | "UNSURE" }[],
      biography: { paragraphs: { text: string; documentIds: string[] }[] ; usesWikipediaText: boolean } | null,
      photos:   { candidateId: string; alt: string }[],
      works:    { candidateId: string }[],
      music:    { candidateId: string }[],
      videos:   { candidateId: string }[],
      projects: { candidateId: string | null; name: string; role: string | null; years: string | null; url: string | null; documentIds: string[] }[],
      products: { title: string; kind: "RELEASE" | "BOOK" | "MERCH" | "TICKETS" | "OTHER"; year: number | null; url: string | null; documentIds: string[] }[],
      links:    { candidateId: string }[],
      needsReview: boolean,
      reviewNotes: string[]
    }
    ```
  - `PROMPT_VERSION` (рядок `"2026-11-28.1"`; змінювати разом із промптом).
  - `systemPrompt(): string` — незмінний, кешується (`cache_control: {type: "ephemeral"}`). Вимоги промпту:
    - писати українською, енциклопедично й нейтрально;
    - лише факти з документів, кожен абзац із `documentIds`;
    - для живих людей — без оцінок і приватного життя, якого немає в джерелах;
    - 3–10 абзаців залежно від обсягу джерел; `null`, якщо не набирається хоча б 2 підтверджених абзаців;
    - вердикт для кожного документа; `DIFFERENT`, якщо документ про іншу особу;
    - вибирати лише з кандидатів, ≤ 20 кожного типу, найважливіші спершу;
    - продукти й проєкти — з документів;
    - назви власні й імена — українською, як у документах;
    - `needsReview = true`, якщо джерела суперечать одне одному або ідентичність сумнівна.
  - `userMessage(bundle): string` — дані митця, документи (`<document id=…>`) і таблиці кандидатів з `id`.
  - `requestParams(bundle, cfg)` — `{ model, max_tokens: 16000, system, messages, output_config: { effort, format } }`, thinking adaptive за замовчуванням (параметр не передається).
  - `synthesizeDirect(bundle, cfg, client): Promise<DraftResult>`:
    - `client.beta.messages` з `betas: ["server-side-fallback-2026-07-01"]` і `fallbacks: "default"`;
    - `stop_reason` `refusal` → `{status: "REFUSED"}`, `max_tokens` → `{status: "TRUNCATED"}`;
    - інакше JSON розбирається й перевіряється `ProfileDraft.safeParse`.
    - `DraftResult = { status: "OK"|"REFUSED"|"TRUNCATED"|"INVALID"; draft?: ProfileDraft; usage; model }`.
  - `submitBatch(bundles, cfg, client): Promise<string>`:
    - `client.messages.batches.create` з `custom_id` = artistId, по ≤ 1000 запитів у batch;
    - запис у `batches.json` і стан митців (`batchId`, `status: "PENDING"`) **до** повернення;
    - митці з PENDING-batch повторно не подаються.
  - `collectBatches(cfg, client)`:
    - для кожного batch зі статусом не `ended` — `retrieve`; для `ended` — `results`;
    - `succeeded` → перевірка як у direct і `drafts/<id>.json`;
    - `errored`, `expired`, refusal, truncated або invalid → один повтор `synthesizeDirect`; повторна невдача → `needsReview` зі статусом помилки.
  - `estimateCost(bundles, cfg)`: токени ≈ символи / 3.5, тарифи `claude-opus-5-5` ($4 і $20 за 1 млн), batch −50%, вихід 6000 на митця.
  - CLI `synthesize [--mode batch|direct] [--limit N] [--ids …] [--dry-run] [--yes] [--wait]`:
    - вибирає митців, у яких змінився `bundleHash`, `PROMPT_VERSION` або `model`;
    - друкує оцінку;
    - оцінка > `confirmUsd` без `--yes` → зупинка;
    - `--wait` опитує batch кожні 60 с до завершення, без нього лише подає/збирає.
  - Без ключа: ані `ANTHROPIC_API_KEY`, ані `ant auth` → зрозуміле повідомлення, як задати ключ.

- [ ] **Step 1: Тести** з фейковим клієнтом:
  - `requestParams` (модель `claude-opus-5-5`, немає `budget_tokens`/`temperature`, system закешований, effort із конфігу);
  - `userMessage` містить кожен документ і кожен кандидат з id;
  - direct: OK, refusal, `max_tokens`, невалідний JSON;
  - batch: повторне `submit` не створює другий batch для PENDING;
  - `collect` складає результати за `custom_id`, а не за порядком;
  - `errored` → повтор direct;
  - перерваний процес після `create` (запис у `batches.json` уже є) → наступний запуск лише збирає;
  - `estimateCost`;
  - `--dry-run` не викликає API.
- [ ] **Step 2:** FAIL → реалізація → PASS.
- [ ] **Step 3: Commit** `feat(scraper): Claude profile synthesis with batches, fallbacks and cost guard`.

### Task 6: Складання, перевірка, експорт, `run`, `report`, `remove`

**Files:**
- Create: `scraper/src/assemble/assemble.ts`, `src/export/export.ts`, `src/report.ts`, `test/assemble.test.ts`, `test/export.test.ts`, `test/run.test.ts`
- Modify: `src/cli.ts`

**Interfaces:**
- Consumes: `ArtistBundle`, `ProfileDraft`, `NashiAdminClient`, `EnrichmentInput` (план 2).
- Produces:
  - `assemble(bundle, draft, model): { input: EnrichmentInput; contentHash: string; dropped: {kind, reason}[] }`:
    1. Документи з вердиктом `DIFFERENT` і всі кандидати з тим самим `sourceId` прибираються.
    2. Невідомі `candidateId` відкидаються.
    3. Абзаци без жодного відомого `documentId` відкидаються.
    4. Біографія без абзаців → `null`.
    5. Обрізання за D-75 (≤ 20, абзац ≤ 2000, разом ≤ 20 000).
    6. Джерела біографії — документи, на які посилаються абзаци, в порядку першої появи, ≤ 20.
    7. Ліцензія біографії — `CC BY-SA 4.0`, якщо `usesWikipediaText` або серед джерел є документ WIKIPEDIA, інакше `null`.
    8. Фото: `store = storeAllowed`, `alt` від Claude.
    9. `musicianSlug` проєкту — з кандидата.
    10. `url` продукту чи проєкту без кандидата мусить трапитися в текстах або URL пакета, інакше `null`.
    11. Посилання — дедуплікація за нормалізованим URL.
    12. `contentHash` = sha256 від канонічного JSON `input` без самого поля `contentHash`.
    13. Результат — `out/<id>.json`.
  - `exportProfiles(cfg, client, opts: { includeFlagged, dryRun, limit, ids })`:
    - пропускає митців, у яких `contentHash` дорівнює хешу на сервері (з `targets.json`), і митців з `needsReview`, якщо немає `includeFlagged`;
    - `PUT` послідовно; 400 → помилки в стан, далі наступний; 401 → зупинка;
    - підсумок: експортовано, без змін, на перевірці, помилок, фото збережено/посилань/пропущено.
  - `run [--limit N] [--new-only] [--stale-days 90] [--mode batch|direct] [--yes]`: sync → collect → synthesize (batch: подати й одразу зібрати готові; незавершені продовжать наступні запуски) → assemble → export для готових.
  - `report`: `out/report.md`. У ньому зведення за етапами, витрати за `usage`, список `needsReview` з `reviewNotes`, топ причин відкидання.
  - `remove --ids …`: `deleteEnrichment` і очищення `export` у стані.

- [ ] **Step 1: Тести:**
  - `assemble`:
    - кожне правило вище окремо;
    - 25 фото → 20;
    - вердикт `DIFFERENT` прибирає кандидатів джерела;
    - однаковий вхід → однаковий `contentHash`;
    - результат проходить zod-схему `EnrichmentInput`, побудовану за контрактом.
  - `export` (фейковий клієнт):
    - пропуск за хешем;
    - `needsReview` пропускається;
    - 400 записується, решта йде;
    - 401 зупиняє;
    - `--dry-run` не робить PUT.
  - `run` — з фейковими джерелами, Claude і сервером:
    - два митці проходять до експорту;
    - другий `run` нічого не робить;
    - зміна `PROMPT_VERSION` запускає лише synthesize→export.
- [ ] **Step 2:** FAIL → реалізація → PASS.
- [ ] **Step 3: Commit** `feat(scraper): assemble, export, run, report and remove`.

### Task 7: Веб-дослідження (опційне), розклад, README, перевірка наживо

**Files:**
- Create: `scraper/src/claude/research.ts`, `test/research.test.ts`, `scraper/README.md`, `scraper/launchd/now.nashi.scraper.weekly.plist.example`, `now.nashi.scraper.monthly.plist.example`
- Modify: `src/collect/collect.ts` (`--research`), `src/cli.ts`, корінь `README.md` (розділ «Скрейпер»)

**Interfaces:**
- Produces:
  - `research(bundle, cfg, client): Promise<SourceDocument | null>`. Викликається лише з `--research` і лише для митців, у яких сума текстів документів < 3000 символів.
    - Прямий запит з `tools: [{type: "web_search_20260209", name: "web_search", max_uses: 5}, {type: "web_fetch_20260209", name: "web_fetch", max_uses: 5}]` і `blocked_domains` для російських доменів (`.ru`, `.su`) та соцмереж.
    - Завдання: зібрати перевірювані факти про митця з URL джерел у вигляді нотаток.
    - Обробляє `pause_turn` (продовжує, ≤ 3 рази) і помилки server-tool у блоках результату (не винятки).
    - Результат — `SourceDocument { id: "research", kind: "RESEARCH", … }` з текстом нотаток і URL джерел, на які посилаються факти.
  - launchd-приклади:
    - щотижня в неділю о 04:00 `run --new-only --yes` з `SCRAPER_CONFIRM_USD=30`;
    - 1-го числа о 04:30 `run --stale-days 90`;
    - логи в `scraper/.data/logs/`.
  - README (українською):
    - що робить і чого не робить (без production, без чужих файлів);
    - налаштування `.env` і токенів;
    - етапи й команди;
    - вартість і `--dry-run`;
    - розклад (`launchctl bootstrap gui/$(id -u) …`, як вимкнути);
    - де дані й як почати з нуля;
    - як прибрати профіль.

- [ ] **Step 1: Тести** `research.test.ts` (фейковий клієнт): `pause_turn` продовжується; помилка web_search не кидає виняток; багатий митець не досліджується.
- [ ] **Step 2:** FAIL → реалізація → PASS; `npm test -w scraper && npm run typecheck -w scraper`.
- [ ] **Step 3: Перевірка наживо без Claude.** На локальному стеку (`infra/docker-compose.prod.yml`, `http://localhost:8088`, тестовий `NASHI_ADMIN_API_TOKEN`): `sync`, `collect --limit 3` по реальних джерелах; переглянути пакети.
- [ ] **Step 4: Перевірка наживо з Claude — лише зі згоди власника проєкту** (кошти): `synthesize --mode direct --ids <2 митці>`, `assemble`, `export` на локальний стек; відкрити сторінки музикантів і перевірити біографію, плеєри, фото.
- [ ] **Step 5: Commit** `feat(scraper): optional web research, launchd schedules and README`.
