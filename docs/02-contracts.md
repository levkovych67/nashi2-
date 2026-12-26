# «Наші V2» — спільні контракти

Дата: 2026-11-17. Нормативний документ для обох команд: що б не робила одна команда, вона не порушує цей файл без
узгодження з іншою. Зміна контракту = зміна цього файлу + `contracts/openapi.yaml` в одному коміті.

Зміст:
1. Загальні правила API
2. Ендпойнти і схеми
3. Модель даних (MongoDB)
4. Розміщення піна — формула
5. Дизайн-токени
6. Каталог рішень студії (ID рішень і варіантів)
7. Пакет handoff (студія → продукт)
8. Тексти інтерфейсу (`copy.uk.json`)
9. Тека `contracts/`: фікстури і геодані

---

## 1. Загальні правила API

- База: `/api/v2`. JSON, `camelCase`, UTF-8. Часткові дати — рядок `YYYY`, `YYYY-MM` або `YYYY-MM-DD` (як у V1).
  Мітки часу — ISO 8601 UTC (`2026-11-17T10:15:00Z`). Координати в тілах — `lat`, `lon` (числа);
  у масивах `center`/`bbox` — порядок GeoJSON: `[lon, lat]`, `[west, south, east, north]`.
- Публічні ендпойнти без автентифікації. Виняток — адмін-API скрейпера `/api/v2/admin/**` (розділ 2.13): Bearer-токен (його викликає лише локальний скрейпер, не браузер). CORS — лише origin-и з `nashi.cors.allowed-origins`, без credentials.
- Помилки — RFC 9457, `Content-Type: application/problem+json`:
  ```json
  {
    "type": "https://nashi.example/problems/validation",
    "title": "Некоректні дані",
    "status": 400,
    "detail": "Поле summary коротше за 30 символів",
    "instance": "/api/v2/submissions",
    "code": "VALIDATION_FAILED",
    "errors": [{ "field": "summary", "message": "Мінімум 30 символів" }]
  }
  ```
  Коди `code`: `VALIDATION_FAILED` (400), `NOT_FOUND` (404), `PAYLOAD_TOO_LARGE` (413),
  `UNSUPPORTED_MEDIA_TYPE` (415), `RATE_LIMITED` (429, заголовок `Retry-After` у секундах), `INTERNAL` (500),
  `UNAVAILABLE` (503).
- Тексти `title`, `detail`, `errors[].message` — українською, безпечні для показу користувачу.
- Кешування: `GET /map/*` і `GET /filters` віддають `ETag` і `Cache-Control: public, max-age=60`;
  `If-None-Match` → `304`.

## 2. Ендпойнти і схеми

### Перелічення

| Тип | Значення |
|---|---|
| `Region` | `CRIMEA`, `VINNYTSIA`, `VOLYN`, `DNIPROPETROVSK`, `DONETSK`, `ZHYTOMYR`, `ZAKARPATTIA`, `ZAPORIZHZHIA`, `IVANO_FRANKIVSK`, `KYIV`, `KIROVOHRAD`, `LUHANSK`, `LVIV`, `MYKOLAIV`, `ODESA`, `POLTAVA`, `RIVNE`, `SUMY`, `TERNOPIL`, `KHARKIV`, `KHERSON`, `KHMELNYTSKYI`, `CHERKASY`, `CHERNIVTSI`, `CHERNIHIV`, `KYIV_CITY`, `SEVASTOPOL_CITY` (27) |
| `MusicianKind` | `PERSON`, `BAND` |
| `OriginBasis` | `BIRTH` (місце народження), `FORMATION` (місце заснування гурту), `ORIGIN` (місто походження зі слів заявника) |
| `PinPrecision` | `EXACT`, `SETTLEMENT`, `CITY` |
| `AudioSource` | `UPLOAD`, `DEEZER`, `ITUNES`, `COMMONS` |
| `LinkPlatform` | `SPOTIFY`, `APPLE_MUSIC`, `DEEZER`, `YOUTUBE_MUSIC`, `SOUNDCLOUD`, `BANDCAMP`, `YOUTUBE`, `WIKIPEDIA`, `WEBSITE`, `INSTAGRAM`, `FACEBOOK`, `TIKTOK`, `TELEGRAM`, `X`, `OTHER` |
| `LinkGroup` | `MUSIC` (Spotify, Apple Music, Deezer, YouTube Music, SoundCloud, Bandcamp), `VIDEO` (YouTube), `REFERENCE` (Wikipedia, Website), `SOCIAL` (решта) |
| `PlaceType` | `CITY`, `TOWN` (селище, смт), `VILLAGE`, `OTHER` |
| `WorkType` | `ALBUM`, `SINGLE`, `SONG`, `COMPOSITION`, `OTHER`, `PAINTING`, `SCULPTURE`, `BUILDING`, `BOOK`, `POETRY`, `PLAY`, `FILM`, `ROLE`, `EXHIBITION`, `MEDIA_WORK` (D-140) |
| `Discipline` | `MUSIC`, `PAINTING` (живопис і графіка), `SCULPTURE`, `ARCHITECTURE_DESIGN`, `ACTING`, `DIRECTING`, `LITERATURE`, `DIGITAL_MEDIA` (D-136); порядок — частина контракту: `MapDots.disciplines` називає дисципліну її індексом |
| `Gender` | `FEMALE`, `MALE` (Вікідані P21; щоб назвати вид митця — «художниця», «поет») |
| `MusicProvider` | `SPOTIFY`, `APPLE_MUSIC`, `DEEZER`, `SOUNDCLOUD`, `BANDCAMP` |
| `MusicEmbedKind` | `ARTIST`, `ALBUM`, `TRACK`, `PLAYLIST` |
| `ProductKind` | `RELEASE`, `BOOK`, `MERCH`, `TICKETS`, `OTHER` |
| `SkipReason` | `NOT_FREE_LICENSE`, `HOST_NOT_ALLOWED` (фото лишається посиланням), `TOO_LARGE`, `NOT_AN_IMAGE`, `DOWNLOAD_FAILED` (фото відкинуто) |

Назви регіонів (`name` у відповідях): «Автономна Республіка Крим», «Вінницька область», …, «Київ», «Севастополь»
(для областей — «<прикметник> область», як у V1 `Region.uaName`).

Історична назва: шляхи `/musicians…` і схеми `Musician…` лишаються, хоча в них усі митці всіх дисциплін (D-139).

### 2.1 `GET /api/v2/map/pins` — усі опубліковані митці з пінами

Повна читабельна форма пінів. Сайт її не завантажує (D-147): при 15–20 тис. пінів це ≈ 1 МБ gzip, тож карта бере
`/map/dots` (2.1a) при старті й `/map/details` (2.1b) слідом.

```json
{
  "version": "7f3a9c1e",
  "pins": [
    {
      "id": "6650f0c2a1b2c3d4e5f60718",
      "slug": "okean-elzy",
      "name": "Океан Ельзи",
      "kind": "BAND",
      "lat": 49.8412,
      "lon": 24.0297,
      "region": "LVIV",
      "placeId": "Q36036",
      "thumbUrl": "https://cdn.nashi.example/artists/6650…/thumb.jpg",
      "hasAudio": true,
      "hasTrack": true,
      "disciplines": ["MUSIC"]
    }
  ]
}
```
- `thumbUrl` може бути відсутнім (тоді UI показує ініціал). `version` = `ETag` без лапок.
- `disciplines` — дисципліни митця, перша — основна (D-137): за нею позначка на піні (D-146) і фільтр (D-145).
- `hasTrack` — у музичних вбудовуваннях профілю є валідний трек Deezer (`DEEZER` `TRACK`): з таких пінів
  випадкова музика карти обирає митця (D-98).
- `independenceBorn: true` — митець народився в незалежній Україні (D-156): `dates.birth` не раніше `1991-08-24`;
  відомий лише рік — з 1992 (1991 не рахується), лише місяць — з `1991-09`. Такі пін і цяточка блакитні. Поле є лише
  зі значенням `true`; відсутнє — ні або дата невідома.
- `submitted: true` — митця додали люди, а не скрейп (D-169): модерована пропозиція самого митця чи відвідувача,
  `source` `SUBMISSION` або `V1_MIGRATION` (додані формою V1). Такі пін і цяточка жовті; жовтий важливіший за
  блакитний (колір обирає сайт). Поле є лише зі значенням `true`.
- Митці без піна (місце не в Україні) сюди не входять.

### 2.1a `GET /api/v2/map/dots` — цяточки стовпчиками, при старті карти (D-147)

```json
{
  "version": "7f3a9c1e",
  "places": ["Q36036", "Q1899"],
  "regions": ["LVIV", "KYIV_CITY"],
  "counts": [1, 2],
  "lat": [498412, 6089, -12],
  "lon": [240297, 64937, 37],
  "disciplines": ["0", "1", "6"],
  "flags": [7, 0, 0]
}
```
- Піни групами за населеним пунктом (за `placeId`, далі за `id`): група g — `counts[g]` пінів із `places[g]` і
  `regions[g]`. Масиви `lat`, `lon`, `disciplines`, `flags` — по елементу на пін.
- Координати — цілі градуси × 10⁴, кожна — різниця з попереднім піном (першого — з 0).
- `disciplines[i]` — символ на дисципліну, індекс у переліку `Discipline` (0 — `MUSIC`), основна перша.
- `flags[i]` — біти: 1 — гурт, 2 — `hasAudio`, 4 — `hasTrack`, 8 — `independenceBorn` (D-156), 16 — `submitted`
  (D-169). Клієнт читає біти через `&`: невідомі нові біти старий клієнт пропускає.
- Частина пінів (D-154): `?discipline=<Discipline>` — лише піни, серед дисциплін яких є ця; `?withoutDiscipline=` —
  лише ті, серед яких її немає (обидва можна поєднати; невідоме значення — `400`). Частина закодована сама по собі
  (свої групи, різниці від 0) з тією самою `version`, що й усі піни. Сайт бере спершу `?discipline=MUSIC`, тоді у фоні
  `?withoutDiscipline=MUSIC`: частини не перетинаються й разом дають усі піни.
- Бюджет: ≤ 300 КБ gzip при 20 тис. пінів разом з `/map/places`, `/map/regions`, `/filters` (тест бюджету на бекенді).

### 2.1b `GET /api/v2/map/details` — деталі пінів стовпчиками, слідом за цяточками (D-147)

```json
{
  "version": "7f3a9c1e",
  "thumbBase": "https://cdn.nashi.example/",
  "ids": ["6650f0c2a1b2c3d4e5f60718", "6650f0c2a1b2c3d4e5f60720", "6650f0c2a1b2c3d4e5f60721"],
  "slugs": ["okean-elzy", "oleksandr-murashko", "leonid-kyselov"],
  "names": ["Океан Ельзи", "Олександр Мурашко", "Леонід Кисельов"],
  "thumbs": ["artists/{id}/0-thumb_a96.jpg", "https://upload.wikimedia.org/…/96px-Murashko.jpg", ""]
}
```
- Ті самі піни, що в `/map/dots` тієї ж `version`, у тому самому порядку: індекс i тут — пін i там. Різні `version` —
  клієнт перезапитує обидва. `?discipline=` / `?withoutDiscipline=` — та сама частина, що в `/map/dots` (D-154).
- `thumbs[i]`: порожній — фото немає; що починається з `https://`, `http://` або `/` — адреса як є; інакше — шлях від
  `thumbBase`, у якому `{id}` означає `ids[i]`.
- Обидва ендпойнти — `ETag` / `If-None-Match`, як решта `/map/*`.

### 2.2 `GET /api/v2/map/regions` — 27 регіонів з кількостями

```json
[
  { "code": "LVIV", "name": "Львівська область", "center": [24.0, 49.7], "bbox": [22.6, 48.7, 25.5, 50.6], "count": 487 }
]
```
Завжди 27 елементів, `count` може бути 0. `center` — візуальний центр (polylabel) полігону.

### 2.3 `GET /api/v2/map/places` — населені пункти, з яких є хоча б один митець

```json
[
  { "placeId": "Q36036", "name": "Львів", "region": "LVIV", "type": "CITY", "lat": 49.8419, "lon": 24.0315, "count": 273 }
]
```

### 2.4 `GET /api/v2/filters` — опис фільтрів (розширювана структура критеріїв)

```json
[
  {
    "key": "region",
    "label": "Область",
    "type": "MULTI_SELECT",
    "options": [{ "value": "LVIV", "label": "Львівська область", "count": 487 }]
  },
  {
    "key": "discipline",
    "label": "Тип митця",
    "type": "MULTI_SELECT",
    "options": [{ "value": "MUSIC", "label": "Музика", "count": 1814 }, { "value": "PAINTING", "label": "Живопис і графіка", "count": 0 }]
  }
]
```
`type`: `MULTI_SELECT` | `SINGLE_SELECT` | `RANGE` | `BOOLEAN`. Критерії: `region` (27 областей) і `discipline` (усі
вісім `Discipline`, D-145; митець з кількома дисциплінами рахується в кожній). Нові критерії (жанр, період,
«є фрагмент») додаються як нові елементи масиву; UI фільтрів рендерить їх за `type`, без переробки.
Значення фільтра в URL продукту: `?<key>=<v1>,<v2>`.

### 2.5 `GET /api/v2/musicians` — список

Параметри: `region` (повторюваний: `region=LVIV&region=KYIV_CITY`), `discipline` (повторюваний, D-145: митці, у яких
є хоча б одна з дисциплін), `q` (пошук за ім'ям, ≥ 2 символи, без
урахування регістру, апострофів і наголосів; запит ділиться на слова за пробілами, і кожне слово має бути в імені, у
будь-якому порядку, D-175), `sort` = `NAME` (за замовчуванням) | `LIKES` | `RECENT` | `RELEVANCE`,
`page` (з 0), `size` (1..100, за замовчуванням 20).

`sort=RELEVANCE` — порядок пошуку над картою (D-175), має сенс разом із `q`: (0) імена, що починаються з усього запиту;
(1) імена, де кожне слово запиту починає слово імені (після пробілу чи дефіса); (2) решта, де слово є лише всередині
слова. У межах групи — `likesCount` за спаданням, далі за ім'ям. Без `q` це `NAME`.

```json
{
  "items": [
    { "id": "…", "slug": "okean-elzy", "name": "Океан Ельзи", "kind": "BAND", "thumbUrl": "…",
      "placeName": "Львів", "region": "LVIV", "likesCount": 1234, "hasAudio": true, "disciplines": ["MUSIC"] }
  ],
  "page": 0, "size": 20, "totalItems": 487, "totalPages": 25
}
```

`placeName` і `region` = `null`, якщо місце походження поза Україною.

### 2.6 `GET /api/v2/musicians/{slug}` — сторінка митця

404 (`NOT_FOUND`), якщо не опублікований.

```json
{
  "id": "…",
  "slug": "solomiia-krushelnytska",
  "name": "Соломія Крушельницька",
  "kind": "PERSON",
  "disciplines": ["MUSIC"],
  "gender": "FEMALE",
  "tagline": "українська оперна співачка",
  "summary": "Соломія Амвросіївна Крушельницька — українська оперна співачка (сопрано), педагогиня.",
  "description": "… повний вступ статті, до 2000 символів …",
  "textSource": {
    "type": "WIKIPEDIA",
    "title": "Крушельницька Соломія Амвросіївна",
    "url": "https://uk.wikipedia.org/wiki/…",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/deed.uk"
  },
  "images": [
    {
      "url": "https://upload.wikimedia.org/…/800px-….jpg",
      "thumbUrl": "https://upload.wikimedia.org/…/400px-….jpg",
      "alt": "Соломія Крушельницька",
      "credit": { "author": "…", "license": "Public domain", "licenseUrl": null, "sourceUrl": "https://commons.wikimedia.org/wiki/File:…" }
    }
  ],
  "origin": {
    "placeId": "Q4251478", "placeName": "Білявинці", "region": "TERNOPIL", "regionName": "Тернопільська область",
    "basis": "BIRTH", "precision": "SETTLEMENT", "lat": 49.07, "lon": 25.32
  },
  "dates": { "birth": "1872-09-23", "death": "1952-11-16", "activeFrom": null, "activeTo": null },
  "genres": ["опера"],
  "materials": {
    "clips": [{ "clipId": "c_01", "title": "Аріозо", "source": "COMMONS", "durationSec": 184, "externalUrl": "https://commons.wikimedia.org/wiki/File:…" }],
    "works": [{ "title": "…", "year": 1995, "type": "ALBUM", "url": "https://…" }],
    "videos": [{ "youtubeId": "dQw4w9WgXcQ", "title": "…" }]
  },
  "links": [{ "platform": "SPOTIFY", "group": "MUSIC", "url": "https://open.spotify.com/artist/…" }],
  "youtubeChannelUrl": "https://www.youtube.com/channel/…",
  "biography": null,
  "projects": [],
  "products": [],
  "likesCount": 1234,
  "hasAudio": true,
  "updatedAt": "2026-11-17T10:15:00Z",
  "submitted": false,
  "submittedBy": null
}
```
- `textSource` = `null` для тексту від заявника. `credit` = `null` для наших завантажень.
- `summary` може бути `null`, якщо стаття без вступу (або в джерелі його немає).
- `credit.author` / `credit.license` можуть бути `null`, якщо Wikimedia Commons їх не вказує (поля є завжди).
- `origin` = `null`, якщо музикант не на карті (місце поза Україною) — сторінка все одно відкривається.
- `origin.lat/lon` — координати **піна** (те, що на карті). `images` може бути порожнім.
- `disciplines` — дисципліни, перша основна (D-137); `gender` — `FEMALE` | `MALE` | `null` (невідомо): з них профіль
  називає вид митця («Художниця», «Поет», «Актор і режисер», D-139).
- `materials.works[]` — `{title, year?, type, url?, image?, clipId}`; роботи з Вікіданих за дисципліною (D-140) або
  із заявки (D-165), до 100. `image` — `{url, thumbUrl?, credit, uploaded}`: зображення твору з Commons за посиланням
  (не зберігаємо, `credit` обов'язковий, `uploaded: false`) або завантажене заявником (`uploaded: true`, зберігаємо ми,
  `credit = null`; сайт підписує «Надано митцем» / «Надано відвідувачем» за `submittedBy`), або `null`. `clipId` —
  власний трек роботи з `materials.clips` (грає як фрагмент, 2.7), інакше `null`. Роботи із заявки йдуть першими, і ні
  збагачення, ні Вікіпедія їх не замінюють.
- `submitted` — митця додали люди (заявка чи форма V1), не скрейп: його пін жовтий (D-169). `submittedBy` — `SELF`
  (запропонував сам митець), `OTHER` (відвідувач) або `null` (невідомо: стара заявка, форма V1; або не із заявки), D-170.
- `videos` може бути порожнім (у фазі 1 заповнюється лише якщо налаштовано ключ YouTube Data API).
- Поля збагачення (D-70…D-75): `biography` (`{paragraphs, sources[{title,url}], license, aiModel, updatedAt}` або `null`,
  якщо профіль не збагачено), `projects` (`{name, role?, years?, url?, musicianSlug?}`), `products`
  (`{title, kind, year?, url?}`), `materials.music` (`{provider, kind, externalId, title?, url}` — офіційні плеєри,
  файлів не зберігаємо). Кожен список ≤ 20 (D-75); абзаців біографії ≤ 30, кожен ≤ 2000 символів, разом ≤ 20 000.
- Правила об'єднання збагачення з даними Вікіпедії (D-71):
  - `biography` — лише зі збагачення; `music`, `projects`, `products` — теж;
  - `images` — спочатку фото Вікіпедії (перше лишається портретом піна), далі фото збагачення без дублів за
    `credit.sourceUrl`/`url`, разом ≤ 20;
  - `works`, `videos` — зі збагачення, якщо воно непорожнє, інакше з даних Вікіпедії;
  - `links` — об'єднання без дублів за нормалізованим URL, ≤ 20.
- Фото збагачення з вільною ліцензією (D-72) мають `key`/`thumbKey` у нашому S3 (URL з `NASHI_S3_PUBLIC_BASE_URL`);
  решта — посилання на оригінал із обов'язковим `credit.sourceUrl`.

### 2.7 `GET /api/v2/musicians/{id}/fragment` — випадковий фрагмент

Параметр `exclude` (необов'язковий) — `clipId`, який не повторювати. `204 No Content`, якщо аудіо немає.

```json
{
  "clipId": "c_01",
  "url": "https://cdnt-preview.dzcdn.net/…mp3?hdnea=…",
  "startSec": 7.5,
  "durationSec": 15,
  "fadeInMs": 300,
  "fadeOutMs": 600,
  "title": "Обійми",
  "source": "DEEZER",
  "attribution": "Прев'ю: Deezer",
  "externalUrl": "https://www.deezer.com/track/…",
  "expiresAt": "2026-11-17T10:30:00Z"
}
```
- `url` грається напряму браузером. Для `DEEZER` посилання тимчасове (`expiresAt`): клієнт не кешує його довше.
- Інваріант: `0 ≤ startSec` і `startSec + durationSec ≤ тривалість кліпу`; якщо кліп коротший за фрагмент —
  `startSec = 0`, `durationSec` = тривалість кліпу.

### 2.8 `POST /api/v2/musicians/{id}/likes` — лайки

Тіло: `{ "count": 3 }` (ціле 1..50). Відповідь `200`: `{ "likesCount": 1237 }`. Помилки: 400, 404, 429.

### 2.9 `GET /api/v2/places/search` — автодоповнення населених пунктів

Параметри: `q` (≥ 2 символи, префікс слова, без урахування регістру й апострофів), `region` (необов'язковий),
`limit` (1..20, за замовчуванням 10). Сортування — за населенням спадно.

```json
[
  { "placeId": "Q465104", "name": "Броди", "type": "CITY", "region": "LVIV", "regionName": "Львівська область", "lat": 50.078055555, "lon": 25.154166666 }
]
```

### 2.10 `POST /api/v2/submissions` — пропозиція митця

Два тіла на одному шляху (D-164); обидва мають той самий ліміт (5 заявок на годину з IP) і ту саму пастку `faxNumber`.

**`application/json` — форма профілю (`SubmissionProfileRequest`, D-158, D-159).** Файли завантажено раніше (2.15), тут
вони названі за `uploadId`.
```json
{
  "relation": "SELF",
  "kind": "PERSON",
  "disciplines": ["PAINTING", "MUSIC"],
  "name": "Марія Степова",
  "originPlaceId": "Q36036",
  "birthPlaceId": null,
  "birthYear": 1994,
  "summary": "Від 30 до 1000 символів",
  "biography": "До 6000 символів, абзаци через порожній рядок",
  "genres": ["пейзаж"],
  "portraitUploadId": "Zm9vYmFyYmF6cXV4MTIzNA",
  "photoUploadIds": [],
  "works": [
    { "type": "PAINTING", "title": "Степ", "year": 2021, "uploadId": "…", "url": null, "description": "олія, полотно" },
    { "type": "SONG", "title": "Колискова", "year": 2022, "uploadId": "…", "url": null, "description": null },
    { "type": "EXHIBITION", "title": "Море", "year": 2023, "uploadId": null, "url": "https://gallery.example/sea" }
  ],
  "links": ["https://www.instagram.com/…"],
  "youtubeChannelUrl": null,
  "wikipediaUrl": null,
  "contactEmail": "maria@example.com",
  "consentPublish": true,
  "rightsConfirmed": true,
  "consentVersion": "2026-12",
  "faxNumber": ""
}
```
Правила (сайт = сервер, ключі полів однакові): `relation` `SELF | OTHER` і `kind` обов'язкові; `disciplines` 1..3 без
повторів, перша — основна; `name` 2..100; `originPlaceId` — існуючий `placeId`; `birthPlaceId` і `birthYear`
(1900..поточний рік) — лише для `PERSON`; `summary` 30..1000; `biography` ≤ 6000; `genres` ≤ 5, кожен 2..40;
`portraitUploadId` обов'язковий, `photoUploadIds` ≤ 4; `works` 1..12: `type` дозволений дисциплінами (MUSIC — SONG,
SINGLE, ALBUM, COMPOSITION; PAINTING — PAINTING, EXHIBITION; SCULPTURE — SCULPTURE, EXHIBITION; ARCHITECTURE_DESIGN —
BUILDING, OTHER; ACTING — ROLE, FILM, PLAY; DIRECTING — FILM, PLAY; LITERATURE — BOOK, POETRY, PLAY; DIGITAL_MEDIA —
MEDIA_WORK; будь-яка — OTHER), `title` 1..200, `year` 1800..поточний рік, хоча б одне з `uploadId` і `url`
(абсолютний `http(s)` ≤ 2048), `description` ≤ 300; `links` 1..10 абсолютних `http(s)` будь-яких платформ;
`youtubeChannelUrl`, `wikipediaUrl` — як нижче; `contactEmail` ≤ 200; `consentPublish` і `rightsConfirmed` = `true`;
`consentVersion` 1..32 `[A-Za-z0-9._-]`. Завантаження: існує, не старше 24 год, ще не забране, названо в заявці раз;
портрет і фото — зображення; файл роботи — зображення для будь-якого типу, трек — лише для SONG, SINGLE, ALBUM,
COMPOSITION; треків ≤ 5; усі файли разом ≤ 150 МБ. Помилки — `400` з полями `portraitUploadId`, `photoUploadIds[1]`,
`works[3].uploadId` («застаріло», «уже використано», «не той вид файла»), `works[3].title` тощо. Прийнята заявка
забирає кожне завантаження (лише раз), копіює файли в приватні `submissions/{sid}/` і видаляє з `uploads/`; пастка
відповідає `202` і одразу видаляє названі завантаження. `contactEmail` не з'являється в жодній відповіді API (D-168).
`description` роботи бачать лише модератори (у профілі його немає).

**`multipart/form-data` — стара форма (застаріле, D-164, D-171):** частина `data` (`application/json`, схема нижче),
частини `images` (1..5 файлів: `image/jpeg`, `image/png`, `image/webp`; ≤ 10 МБ кожен; ≤ 55 МБ увесь запит). Кожен
такий запит пишеться в лог; гілку приберуть після 14 днів без них.

```json
{
  "name": "Назва або ім'я",
  "kind": "BAND",
  "originPlaceId": "Q36036",
  "birthPlaceId": null,
  "summary": "Від 30 до 1000 символів",
  "genres": ["інді", "фолк"],
  "links": ["https://open.spotify.com/artist/…", "https://soundcloud.com/…"],
  "youtubeChannelUrl": "https://www.youtube.com/@…",
  "wikipediaUrl": null,
  "contact": "telegram @nick або email",
  "consent": true,
  "faxNumber": ""
}
```
Правила: `name` 2..100; `kind` обов'язковий; `originPlaceId` — існуючий `placeId` (з 2.9); `birthPlaceId` — існуючий
або `null` (лише для `PERSON`); `summary` 30..1000; `genres` ≤ 5, кожен 2..40; `links` 1..10 абсолютних `http(s)` URL,
щонайменше одне з групи `MUSIC` або `VIDEO` (платформу визначає сервер), разом із `youtubeChannelUrl` теж зараховується;
`youtubeChannelUrl` — домен `youtube.com`/`youtu.be`; `wikipediaUrl` — домен `uk.wikipedia.org` або `en.wikipedia.org`;
кожне посилання (`links[i]`, `youtubeChannelUrl`, `wikipediaUrl`) ≤ 2048 символів; `originPlaceId`, `birthPlaceId` ≤ 32;
`contact` ≤ 200; `consent` = `true`; `faxNumber` — пастка для ботів: має бути порожнім, інакше сервер відповідає
`202`, але заявку мовчки відкидає.

Відповідь `202`: `{ "id": "…", "status": "PENDING" }`. Помилки: 400 `VALIDATION_FAILED` (з `errors[]` по полях,
`field` для файлів — `images[2]`), 413, 415, 429, 503 `UNAVAILABLE` (сервер обробляє забагато фото одночасно —
повторити пізніше). Фото понад 40 Мп відхиляється як 415.

### 2.11 `GET /api/v2/config/public` — налаштування, від яких залежить UI

```json
{
  "fragmentSeconds": 15,
  "map": { "regionMaxZoom": 7, "placeMaxZoom": 10, "minZoom": 5, "maxZoom": 17 },
  "likes": { "batchMax": 50, "flushMs": 600 },
  "submission": {
    "maxImages": 5, "maxImageMb": 10, "summaryMin": 30, "summaryMax": 1000,
    "maxPhotos": 4, "maxWorks": 12, "maxAudio": 5, "maxAudioMb": 20, "maxTotalMb": 150, "biographyMax": 6000,
    "profileFlow": false
  },
  "turnstileSiteKey": null
}
```
- `submission.maxImages` — фото старої multipart-форми (2.10). Нова форма профілю (D-159, D-161): портрет, ще до
  `maxPhotos` фото, до `maxWorks` робіт (з них до `maxAudio` треків), зображення ≤ `maxImageMb`, трек ≤ `maxAudioMb`,
  усі файли заявки разом ≤ `maxTotalMb`, біографія ≤ `biographyMax` символів.
- `submission.profileFlow` — сайт показує нову форму профілю (D-171); вмикається `NASHI_SUBMISSION_PROFILE_FLOW=true`
  (`nashi.submission.profile-flow`), типово `false`. Бекенд приймає обидва тіла заявки незалежно від прапорця.

### 2.12 `GET /api/v2/health`

`200 {"status":"UP"}` або `503 {"status":"DOWN"}` (MongoDB недоступна; без тексту винятку).

### 2.13 Адмін-API збагачення (`/api/v2/admin/enrichment/artists`)

Для локального скрейпера (план 1), не для браузера; у публічному контракті сайту не використовується, але описаний
в `contracts/openapi.yaml`. Автентифікація (D-74): `Authorization: Bearer <NASHI_ADMIN_API_TOKEN>`.
- Токен порожній — API вимкнене, усі його операції відповідають `404` (відомий недолік: хибний HTTP-метод на
  адмін-шляху тоді дає `405`).
- Токен налаштовано, але коротший за 32 символи — backend не запускається.
- Токен у запиті відсутній чи хибний — `401`.

| Операція | Опис |
|---|---|
| `GET …/artists?page=0&size=500` | Сторінка митців для збагачення `{items, page, size, total}`; `size` 1…1000 (інакше `400 VALIDATION_FAILED`). Елемент: `id`, `slug`, `name`, `kind`, `disciplines` (перша основна; за ними скрейпер обирає джерела, D-141), `status`, `source`, `wikidataId`, `wikiTitle`, `dates`, `placeName`, `links`, `youtubeChannelUrl` і `enrichment` (`{contentHash, updatedAt}` або `null`) |
| `PUT …/artists/{id}` | Тіло `EnrichmentInput`: `contentHash`, `aiModel`, `biography{paragraphs,sources,license}`, `images[{url,thumbUrl,alt,credit,store}]`, `works`, `videos`, `music`, `projects`, `products`, `links[{platform,url}]`. Замінює збагачення цілком. `200 EnrichmentResult` `{artistId, slug, storedImages, linkedImages, skippedImages[{url,reason}], updatedAt}` |
| `DELETE …/artists/{id}` | `204`; прибирає збагачення і збережені фото збагачення. Поля Вікіпедії не чіпає |

- Тіло `PUT` ≤ 512 КБ і обов'язково з `Content-Length`: без нього (chunked) або з більшим тілом — `400 VALIDATION_FAILED` (поле `body`).
  Помилки перевірки — `400 VALIDATION_FAILED` з `errors[]` (ліміти 20 / 30 / 2000 / 20 000, D-75).
- Фото (D-72): `store: true` зберігається в S3, лише якщо ліцензія вільна (CC0, Public domain, CC BY, CC BY-SA) і
  хост у `nashi.enrichment.store-image-hosts` (за замовчуванням `upload.wikimedia.org`). Завантаження: пауза ≥ 1 с між
  запитами до хоста, `Retry-After` на `429`/`503`, до 30 с і ≤ 15 МБ (`nashi.enrichment.max-image-bytes`) на фото;
  результат — JPEG до 1600 px і мініатюра 400 px, ключі `artists/{id}/e-<16 hex>.jpg`. Фото, що не збереглося, — у
  `skippedImages` із причиною (`SkipReason`). `PUT` із багатьма фото триває хвилини, тож клієнту потрібен довгий таймаут,
  а host nginx — `proxy_read_timeout` для `/api/v2/admin/` (див. `infra/DEPLOY.md`).

### 2.14 Адмін-API імпорту з Вікіпедії (`/api/v2/admin/wiki-import`, D-150)

Той самий bearer-токен і правила, що в 2.13. Запуск імпорту нових митців для дисциплін — для запусків на проді з
терміналу (у групі модерації те саме робить `/wiki_import <дисципліна>`).

| Операція | Опис |
|---|---|
| `POST …/wiki-import` | Тіло `{ "disciplines": ["PAINTING"] }` (1…8 різних `Discipline`). `202 {started, disciplines}`; `started: false` — імпорт уже йде, новий не запущено. Невідома дисципліна чи порожній список — `400` |
| `GET …/wiki-import` | `200 {running, lastRun}`; `lastRun` — `{status: RUNNING\|OK\|FAILED, startedAt, finishedAt, summary, report}` або `null`. `summary` — той самий рядок, що йде в групу модерації; `report` — з `jobs_runs` |

Імпорт для дисципліни знаходить людей з професією з її дерева (корені й виключення — `OccupationCategories`) за тими
самими правилами, що й музикантів (D-138). Митець, який уже є (за `wikidataId`), отримує дисципліну дописаною в кінець
`disciplines` (D-137), а не дубль.

### 2.15 `POST /api/v2/uploads`, `DELETE /api/v2/uploads/{uploadId}` — файли для заявки (D-160…D-163, D-167)

Форма профілю надсилає кожен файл окремо, одразу після вибору; заявка (2.10, JSON) потім називає його за `uploadId`.

`POST /uploads` — `multipart/form-data`: частина `file` (один файл) і частина `purpose`:

| `purpose` | Приймає | Межі |
|---|---|---|
| `PORTRAIT`, `PHOTO`, `WORK_IMAGE` | зображення JPEG, PNG, WebP | ≤ 10 МБ, коротша сторона ≥ 300 px, ≤ 40 Мп |
| `WORK_AUDIO` | трек MP3, M4A (AAC) | ≤ 20 МБ, від 30 с до 12 хв |

- Вид файла визначає сервер за першими байтами (JPEG `FFD8FF`, PNG `89504E47`, WebP `RIFF…WEBP`, MP3 `ID3` або
  кадр Layer III, M4A `ftyp` з брендом `M4A `/`mp42`/`isom`), а не за назвою чи `Content-Type`. Вид, що не відповідає
  `purpose`, — `415` (`errors[].field` = `file`). GIF, SVG, PDF, відео й архіви не приймаються.
- Зображення завжди перекодовується з пікселів (JPEG до 1600 px + мініатюра 400 px, без EXIF/GPS). Трек розбирається
  з обмеженням часу (5 с), теги (назва, виконавець, коментарі, обкладинка) прибираються; назва з тегів повертається як
  `titleHint`, щоб підставити назву роботи.
- Обов'язковий `Content-Length` (тіло без нього — `400`, `file`). Більший файл — `413`.
- Обмеження (D-167): 40 файлів на годину й 300 МБ на добу з однієї IP — `429` з `Retry-After`; сервер обробляє
  забагато файлів одночасно або незабраних завантажень за добу понад 5 ГБ — `503`.

Відповідь `201 UploadAccepted`:
```json
{ "uploadId": "Zm9vYmFyYmF6cXV4MTIzNA", "kind": "AUDIO", "bytes": 7340032, "width": null, "height": null,
  "durationSec": 195, "titleHint": "Колискова", "expiresAt": "2026-12-07T10:15:00Z" }
```
`uploadId` — 128 випадкових біт у base64url. `bytes` — розмір файла, як його надіслали (з них рахується
`maxTotalMb`). `width`/`height` — збереженого зображення, `durationSec` і `titleHint` — треку; решта `null`. Файл
лежить приватно 24 год (`expiresAt`): заявка мусить назвати його раніше, незабраний потім видаляється.

`DELETE /uploads/{uploadId}` — людина прибрала файл із форми: завантаження видаляється одразу. Завжди `204` (і для
невідомого, застарілого чи вже використаного id — щоб не видавати, які id існують).

---

## 3. Модель даних (MongoDB, база `nashi_v2`)

Внутрішня модель бекенду; фронтенд її не бачить. Дизайн-команді — довідково: які дані взагалі існують.

### `artists`
| Поле | Тип | Примітка |
|---|---|---|
| `_id` | ObjectId | |
| `slug` | string | унікальний; транслітерація імені (КМУ 2010), при конфлікті `-2`, `-3`… |
| `name`, `nameNormalized` | string | нормалізація: нижній регістр, без апострофів `'’ʼ`, лапок, наголосів, зайвих пробілів |
| `disciplines` | string[] | `Discipline`, перша — основна; імпорт дописує нові в кінець (D-137) |
| `gender` | `FEMALE` \| `MALE`? | з Вікіданих (P21); `null` — невідомо |
| `kind` | `MusicianKind` | |
| `status` | `PUBLISHED` \| `HIDDEN` | |
| `source` | `WIKIPEDIA` \| `SUBMISSION` \| `V1_MIGRATION` | |
| `wikidataId`, `wikiTitle` | string? | `wikidataId` — унікальний розріджений індекс |
| `tagline`, `summary`, `description` | string? | |
| `textSource` | object? | як у 2.6 |
| `images` | `{key?, url?, thumbKey?, thumbUrl?, alt, credit?}[]` | `key` — S3, `url` — зовнішній (Commons) |
| `origin` | `{placeId, placeName, region, basis, precision, center: GeoJSON Point}` | `center` — координати населеного пункту |
| `pin` | GeoJSON Point? | індекс `2dsphere`; `null` = не на карті |
| `dates` | `{birth?, death?, activeFrom?, activeTo?}` | |
| `genres` | string[] | українською |
| `links` | `{platform, url}[]` | |
| `youtubeChannelUrl` | string? | |
| `works` | `{title, year?, type, url?, image?, clipId?}[]` | `image` — `{url, thumbUrl?, credit}` з Commons (D-140) або `{key, thumbKey}` завантаженого заявником (`artists/{id}/w-{sha8}.jpg`, D-165); `clipId` — кліп `UPLOAD` у `audio` (трек роботи) |
| `videos` | `{youtubeId, title}[]` | |
| `audio` | `{clipId, source, externalId?, key?, url?, title, durationSec, attribution, externalUrl?}[]` | |
| `audioCheckedAt` | Instant? | коли востаннє шукали аудіо |
| `enrichment` | object? | збагачення від скрейпера (D-70): `{contentHash, aiModel, biography?, images, works, videos, music, projects, products, links, updatedAt}`; замінюється цілком через адмін-API (2.13), поля Вікіпедії вище не змінює; `images` тут — `{key?, thumbKey?, url?, thumbUrl?, alt, credit?}` як у `images` артиста |
| `likesCount` | long | лише `$inc` |
| `submissionId` | string? | |
| `submittedBy` | `SELF` \| `OTHER`? | хто запропонував (заявка v2, D-165); `null` у старих |
| `createdAt`, `updatedAt`, `publishedAt` | Instant | |

Індекси: `slug_unique`, `wikidataId_unique_sparse`, `legacyV1Id_unique_sparse` (внутрішній, для міграції з V1), `pin_2dsphere`, `status_1_origin.region_1`,
`status_1_nameNormalized_1`, `status_1_likesCount_-1`, `status_1_origin.placeId_1`.

### `places` — довідник населених пунктів України
`_id` = Wikidata QID; `name`, `nameNormalized`, `type` (`PlaceType`), `region`, `point` (GeoJSON), `areaKm2?`,
`population?`. Індекси: `nameNormalized_1_population_-1`, `region_1`, `point_2dsphere`. Наповнюється сидом із
Вікіданих (≥ 25 тис. пунктів).

### `submissions`
`_id`, `status` (`PENDING` | `APPROVED` | `REJECTED` | `DISCARDED` — спрацювала пастка), усі поля з 2.10 (крім
`faxNumber` і `consent` → `consentAt`), `imageKeys[]`, `ipHash` (HMAC-SHA-256 з секретною сіллю), `duplicateOfArtistId?`,
`telegram` (`chatId`, `threadId?`, `albumMessageIds[]`, `controlMessageId`), `moderationLog[]`
(`{action: SENT|APPROVED|REJECTED|DUPLICATE_WARNING|FAILED, by?: {telegramUserId, username, displayName}, at, note?}`),
`artistId?`, `createdAt`, `decidedAt?`. Заявка `DISCARDED` зберігає лише `status`, `createdAt`, `ipHash` і `name`
(обрізане до 100 символів) — без опису, посилань та іншого вільного тексту.

Заявка форми профілю (D-164) має `schemaVersion: 2` (документ без поля — стара форма, v1) і замість полів v1:
`relation`, `kind`, `disciplines[]`, `name`, `originPlaceId`, `birthPlaceId?`, `birthYear?`, `summary`, `biography?`,
`genres[]`, `links[]`, `youtubeChannelUrl?`, `wikipediaUrl?`, `portrait: StoredFile`, `photos: StoredFile[]`,
`works[] {title, year?, type, url?, description?, file?: StoredFile}`, `contactEmail`, `consentAt`, `rightsAt`,
`consentVersion`, `fileKeys[]` (усі приватні ключі — для прибирання). `StoredFile {kind, key, thumbKey?, contentType,
bytes, sha256, width?, height?, durationSec?, originalName?}` — ключі `submissions/{sid}/{uploadId}.jpg|mp3|m4a`
(+ `-thumb.jpg`). `contactEmail` ніколи не копіюється в митця й не логується; для `REJECTED` його прибирає нічне
прибирання разом із файлами через 30 днів (D-168), для `APPROVED` він лишається. `telegram` заявки v2 має ще
`mediaMessageIds[]` (усі надіслані повідомлення: фото, зображення робіт, треки, біографія) і `mediaSteps` (скільки
кроків надсилання вже зроблено), щоб повтор дослав лише відсутнє (D-166).

### `uploads` — файли форми до заявки (D-163)
`_id` = `uploadId` (128 випадкових біт, base64url), `purpose` (`UploadPurpose`), `kind` (`IMAGE` | `AUDIO`), `key`
(`uploads/{id}/image.jpg` або `uploads/{id}/audio.mp3|m4a`), `thumbKey?` (`uploads/{id}/thumb.jpg`), `keys[]` (усі
ключі для прибирання), `contentType` (визначений сервером), `bytes` (розмір як надіслали), `sha256` (hex, надісланих
байтів), `width?`/`height?` (збереженого зображення), `durationSec?`, `titleHint?`, `originalName?` (≤ 100 символів,
бачать лише модератори), `ipHash`, `createdAt`, `claimedBy?` (id заявки, що його забрала), `claimedAt?`. Префікс
`uploads/` приватний. Заявка забирає завантаження один раз (`findAndModify` при `claimedBy = null`), копіює файли в
`submissions/{sid}/…` і видаляє з `uploads/`. `UploadCleanupJob` щогодини видаляє кожне завантаження, старше за 24 год,
разом із файлами; запасне — правило життєвого циклу бакета на `uploads/`, 2 дні. Індекси: `createdAt_1` (прибирання й
загальна межа незабраних), `sha256_1`.

### `jobs_runs` (журнал фонових задач)
`_id`, `job` (`WIKI_IMPORT` | `AUDIO_RESOLVE` | `SUBMISSION_CLEANUP` | `V1_MIGRATION` | `UPLOAD_CLEANUP`), `startedAt`,
`finishedAt`, `status`, `report` (довільний документ). `UPLOAD_CLEANUP` пише запис лише тоді, коли було що прибирати.

---

## 4. Розміщення піна — формула

Вхід: `artistId` (hex ObjectId), населений пункт `place` (`placeId`, `lat0`, `lon0`, `type`, `areaKm2?`), точність.

```
R (метри) =
  0                                               якщо precision = EXACT
  clamp(0.6 · sqrt(areaKm2 / π) · 1000, 150, 8000) якщо areaKm2 відома
  CITY → 3000, TOWN → 1200, VILLAGE → 400, OTHER → 400   інакше

h  = SHA-256(UTF-8(artistId + ":" + placeId))
u1 = беззнакове big-endian ціле з байтів h[0..3] / 2^32
u2 = беззнакове big-endian ціле з байтів h[4..7] / 2^32
r  = R · sqrt(u1)          (рівномірно по площі кола)
θ  = 2π · u2
lat = lat0 + (r · cos θ) / 111320
lon = lon0 + (r · sin θ) / (111320 · cos(lat0 · π / 180))
```
Для `EXACT` пін = точні координати, які ввів адміністратор. Пін перераховується лише при зміні `origin`.
Відомі обмеження: у місті з річкою (Київ) пін може опинитися на воді — прийнятно у фазі 1; у фазі 2 — обрізка
маскою суші для 20 найбільших міст.

---

## 5. Дизайн-токени

Формат — W3C Design Tokens Community Group (`$value`, `$type`). Студія заповнює **всі** токени нижче для кожного
напряму айдентики; продукт використовує **лише** їх (CSS-змінна = `--n-` + шлях через дефіс, напр.
`color.surface-raised` → `--n-color-surface-raised`). Додавати нові токени можна; видаляти чи перейменовувати —
лише зі зміною цього розділу.

| Група | Токени |
|---|---|
| Кольори інтерфейсу | `color.bg`, `color.surface`, `color.surface-raised`, `color.overlay`, `color.border`, `color.text`, `color.text-muted`, `color.text-inverse`, `color.accent`, `color.accent-hover`, `color.on-accent`, `color.like`, `color.on-like`, `color.success`, `color.danger`, `color.focus` |
| Кольори карти | `color.map.land`, `color.map.water`, `color.map.road`, `color.map.label`, `color.map.label-halo`, `color.map.ua-border`, `color.map.region-line`, `color.map.region-fill-active` |
| Піни і кластери | `color.pin.ring`, `color.pin.ring-audio`, `color.pin.ring-playing`, `color.pin.fallback-bg`, `color.pin.fallback-text`, `color.cluster.bg`, `color.cluster.text`, `color.cluster.ring` |
| Типографіка | `font.family.display`, `font.family.body`, `font.weight.regular`, `font.weight.medium`, `font.weight.bold`, `font.size.xs` … `font.size.3xl` (7 щаблів, rem), `font.line-height.tight`, `font.line-height.normal` |
| Форма | `radius.sm`, `radius.md`, `radius.lg`, `radius.pill`, `space.1` … `space.12` (крок 4 px), `shadow.sm`, `shadow.md`, `shadow.lg` |
| Рух | `motion.duration.fast` (≈150 ms), `motion.duration.base` (≈250), `motion.duration.slow` (≈400), `motion.duration.map-fly` (1200), `motion.easing.standard`, `motion.easing.emphasized` |
| Розміри | `size.pin.sm`, `size.pin.md`, `size.pin.lg`, `size.touch-min` (≥ 44 px), `size.sheet.peek` (висота згорнутої нижньої шторки) |

Вимоги до значень: контраст тексту ≥ 4.5:1 (`text` на `bg`/`surface`, `on-accent` на `accent`, `on-like` на `like`),
≥ 3:1 для `text-muted` на `surface` і для `cluster.text` на `cluster.bg`. Шрифти — лише з ліцензією для вебу
(OFL або куплена), з кирилицею, файли `woff2` у handoff.

---

## 6. Каталог рішень студії

Кожне рішення має ID і варіанти. Продукт технічно підтримує варіанти з колонки «Технічні ID» (для них потрібна
лише конфігурація або токени). Варіанти, що відсутні в колонці, дизайн може пропонувати вільно — тоді в handoff
мусить бути опис поведінки достатній для імплементації.

| ID рішення | Що вибираємо | Технічні ID варіантів (підтримує продукт) |
|---|---|---|
| `identity` | Айдентика: логотип, палітра, шрифти, тон голосу | вільні ID напрямів; продукт читає лише `tokens.json` |
| `map.basemap` | Стиль базової карти | вільні; продукт читає `map-style.json` |
| `map.initial-view` | Початковий вигляд | `UKRAINE`, `UKRAINE_WITH_NEAR_ME_PROMPT` |
| `map.aggregation` | Як показати кількість | `REGION_PLACE_PIN` (3 рівні, D-12), `PLACE_PIN` (2 рівні, без областей), `CHOROPLETH_PLACE_PIN` (області заливкою з числом), `DOTS_PIN` (усі піни цяточками до міського рівня, далі піни — D-91) |
| `map.pin` | Вигляд піна музиканта | `AVATAR_RING`, `DROP_ICON`, `DOT_LABEL` |
| `map.cluster` | Вигляд бульбашки з числом | `BUBBLE_COUNT`, `BUBBLE_COUNT_LABEL` (число + назва пункту/області) |
| `map.pin-morph` | Як цяточка перетікає в пін (`DOTS_PIN`) | `BUBBLE` (набухає й розкривається бульбашкою), `DROP` (крапля: витягується й розпліскується), `IRIS` (кільце розходиться, аватарка відкривається з центру) |
| `map.pin-badge` | Позначка дисципліни на піні з аватаркою (D-146, D-148) | `LINE_SURFACE` (лінійні значки чорнилом на кружку поверхні, D-135), `LINE_ACCENT` (лінійні значки на кружку акценту), `BOLD_HALO` (жирний значок чорнилом без кружка, з ореолом кольору поверхні) |
| `map.origin-notice` | Пояснення геомітки (D-14; на карті — D-152) | `PERSISTENT_CHIP`, `LEGEND_BAR`, `PIN_CARD_LABEL` (можна поєднувати; хоча б один постійний — D-14), `INFO_BUTTON` (кругла кнопка «i» поруч зі звуком, текст — у підказці під кнопками; у картці й профілі текст лишається постійним) |
| `map.discipline-bar` | Кнопки типів митців унизу карти (D-153): кнопка вмикає свій тип у фільтрі `discipline`, як «Тип митця» | `ICON_ROW` (ряд круглих білих кнопок зі значком), `CHIPS` (пігулки зі значком і коротким підписом), `DOCK` (одна плаваюча панель, значок над крихітним підписом) |
| `audio.mobile-trigger` | Запуск фрагмента на телефоні | `TAP_PREVIEW_AND_PLAY`, `TAP_PREVIEW_PLAY_BUTTON`, `LONG_PRESS_PLAY` |
| `audio.desktop-hover` | Відгук на наведення | `RING_PROGRESS`, `EQUALIZER_BADGE` |
| `audio.player` | Де керування звуком | `MINI_BAR`, `IN_CARD` |
| `musician.preview` | Картка-прев'ю з карти | `BOTTOM_SHEET`, `FLOATING_CARD` |
| `musician.page` | Сторінка музиканта | `HERO`, `EDITORIAL`, `COMPACT` |
| `like.button` | Кнопка лайку і анімація | `HEART_BURST`, `APPLAUSE`, `CUSTOM_SYMBOL` |
| `filters.region` | Фільтр за областю | `SHEET_LIST`, `CHIPS_SCROLL`, `MAP_TAP_REGION` |
| `submission.form` | Форма пропозиції | `SINGLE_PAGE`, `WIZARD` |
| `nav.structure` | Структура навігації | `MAP_ONLY_SHEETS`, `TAB_BAR`, `TOP_BAR_MENU` |
| `onboarding` | Перше відкриття | `NONE`, `FIRST_VISIT_TIPS` |

## 7. Пакет handoff (студія → продукт)

Генерується командою `npm run handoff -w studio` у теку `studio/handoff/` і комітиться. Продукт копіює його в
`web/src/design/` командою `npm run design:sync -w web`.

```
studio/handoff/
  decisions.json      рішення (схема нижче)
  tokens.json         DTCG, обраний напрям айдентики
  tokens.css          згенеровані CSS-змінні --n-* на :root
  map-style.json      стиль MapLibre; URL тайлів — плейсхолдер "{{TILES_URL}}", гліфи — "{{GLYPHS_URL}}"
  copy.uk.json        тексти інтерфейсу (розділ 8)
  assets/             logo.svg, logo-mark.svg, favicon.svg, icons/*.svg, fonts/*.woff2 + LICENSE-*.txt
  screens/<decision-id>/<variant-id>--mobile.png, --desktop.png
  HANDOFF.md          людський опис: кожне рішення, обраний варіант, специфікація поведінки, скриншоти
```

`decisions.json`:
```json
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-15T12:00:00Z",
  "studioCommit": "a1b2c3d",
  "decisions": {
    "audio.mobile-trigger": {
      "variant": "TAP_PREVIEW_AND_PLAY",
      "status": "APPROVED",
      "approvedBy": "Замовник",
      "approvedAt": "2026-12-10",
      "params": { "longPressMs": 400 },
      "note": "Погоджено на зустрічі 10.12"
    }
  }
}
```
`status`: `PROPOSED` | `APPROVED`. Продукт імплементує лише `APPROVED`; для решти — поведінка за замовчуванням
з `01-decisions.md`. `params` — необов'язкові числові/рядкові параметри варіанту (затримки, розміри, пороги зуму).

## 8. Тексти інтерфейсу (`copy.uk.json`)

Плоский JSON «ключ → рядок», множина — ICU MessageFormat (`{count, plural, one {…} few {…} many {…} other {…}}`).
Продукт має тексти за замовчуванням для **всіх** ключів нижче; handoff їх перекриває.

Обов'язкові ключі: `app.name`, `app.tagline`, `map.originNotice`, `map.soundBlockedHint`, `map.backToUkraine`,
`cluster.ariaLabel`, `pin.ariaLabel`, `pin.noAudio`, `preview.play`, `preview.stop`,
`musician.originLabel.BIRTH`, `musician.originLabel.FORMATION`, `musician.originLabel.ORIGIN`,
`musician.precisionNote.CITY`, `musician.likeAria`, `musician.likesCount`, `musician.listenOn`,
`musician.youtubeChannel`, `musician.textSource`, `musician.photoCredit`, `musician.noAudio`,
`filters.title`, `filters.region`, `filters.reset`, `filters.apply`, `list.empty`, `submit.title`, `submit.intro`,
`submit.field.<name>.label` і `.hint` для кожного поля 2.10, `submit.consent`, `submit.send`, `submit.sending`,
`submit.success`, `submit.error.<code>`, `errors.network`, `errors.notFound`, `errors.rateLimited`, `errors.generic`.

## 9. Тека `contracts/`

```
contracts/
  openapi.yaml                 OpenAPI 3.1 за розділом 2          — створює технічна команда (план T, задача 1)
  fixtures/
    map-pins.json              MapPinsResponse                     — створює дизайн-команда (план S, задача 2)
    map-dots.json              MapDots з map-pins.json (D-147)     — build-fixtures.mjs, lib/map-data.mjs
    map-details.json           MapDetails з map-pins.json (D-147)
    disciplines-demo.json      вигадані митці інших дисциплін (D-136): художниця, поет і художник, скульпторка…
    map-regions.json           RegionStat[] (27)
    map-places.json            PlaceStat[]
    filters.json               FilterDefinition[]
    musicians/index.json       сторінка 0 списку (size 20)
    musicians/<slug>.json      MusicianDetails, ≥ 40 шт.: з фото і без, з аудіо і без, PERSON і BAND, з Вікіпедії і від заявника
    fragments/<id>.json        Fragment для кожного з hasAudio = true
    places-search.json         PlaceSuggestion[] (≈ 2000 найбільших пунктів — для моку автодоповнення)
    audio/clip-01.wav … 06     синтетичні звуки 15 с, 22 050 Гц моно (жодних авторських прав)
    img/portrait-N.svg, work-N.svg  абстрактні портрети й зображення робіт вигаданих митців
  test-vectors/
    map-data.json              піни і їхні /map/dots, /map/details — спільна перевірка кодера бекенду й декодера сайту
  geo/
    regions.geojson            27 полігонів, properties: { code, name }, спрощено до ≤ 400 КБ
    ukraine-outline.geojson    зовнішній контур України з Кримом
    regions-meta.json          [{ code, name, center:[lon,lat] (polylabel), bbox }]
  scripts/
    build-fixtures.mjs         з dry-run V1 → fixtures/                — план S, задача 2
    build-geo.mjs              geoBoundaries UKR ADM1 → geo/           — план S, задача 2
```
Джерело фікстур — `nashi-backend/build/wiki-dry-run.json` з V1 (реальні музиканти з Вікіпедії, 21,6 МБ; якщо файла
немає — `./gradlew wikiDryRun` у `nashi-backend`). Джерело геоданих — geoBoundaries gbOpen UKR ADM1 (версія 9469f09, OpenStreetMap/Wambacher, ODbL 1.0;
перевірити, що є 27 одиниць, включно з Кримом і Севастополем; атрибуція — у `contracts/geo/README.md`; UI мапи показує «© OpenStreetMap contributors»).
