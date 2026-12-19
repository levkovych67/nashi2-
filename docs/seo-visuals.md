# Візуал для SEO і шерінгу: що бракує, промпти, доробки

Стан коду на 2026-12-19 (гілка `main`, коміт `351e75a`). Айдентика — затверджена «Нічна карта звуку» (`nichna-karta`).

## 1. Що є зараз

| Що | Стан | Де |
|---|---|---|
| Favicon | є лише `favicon.svg` (бурштинова хвиля на прозорому) | `web/index.html:6`, `web/src/design/assets/favicon.svg` |
| `apple-touch-icon`, PNG-іконки, `site.webmanifest` | немає | `web/public/` містить тільки `mockServiceWorker.js` |
| `<meta name="description">` | лише на сторінці музиканта, ставиться React-ом після завантаження даних | `web/src/pages/MusicianPage.tsx:30-31` |
| `og:*`, `twitter:*` | немає ніде | — |
| `theme-color` | немає | — |
| `<title>` у статичному HTML | `Наші` для всіх адрес | `web/index.html:7` |
| `robots.txt`, `sitemap.xml` | немає (є лише для студії) | `infra/nginx/web.conf` |
| JSON-LD (structured data) | немає | — |
| Alt у фото музиканта | є: `image.alt` або ім'я | `web/src/ui/musician/ImageGallery.tsx:23` |
| Lighthouse SEO | категорія `seo` не перевіряється | `web/lighthouserc.json` |

**Головна проблема не в картинках.** Сайт — чистий SPA: nginx на будь-яку адресу віддає той самий `index.html` (`infra/nginx/web.conf:56-58`). Telegram, Facebook, Viber, X і LinkedIn не виконують JavaScript. Тому навіть якщо додати `og:image` через React, у прев'ю посилання його не буде. Мета-теги для шерінгу мають приходити в HTML від сервера. Див. розділ 4.

## 2. Які картинки потрібні

| # | Файл | Розмір | Для чого | Як робити |
|---|---|---|---|---|
| A | `og-default.png` | 1200×630 | прев'ю головної і запасне для всіх сторінок | фон GPT-Image + лого й слоган поверх |
| B | `og-about.png` | 1200×630 | прев'ю `/about`; той самий фон — hero на сторінці «Про проєкт» | фон GPT-Image + заголовок поверх |
| C | `og-suggest.png` | 1200×630 | прев'ю `/suggest` (заклик додати музиканта) | фон GPT-Image + заголовок поверх |
| D | `og-musician-frame.png` | 1200×630 | рамка-фон для карток музикантів `/m/:slug` | фон GPT-Image; фото і ім'я накладає сервер |
| E | `not-found.png` | 800×600, прозорий фон | ілюстрація на 404 (зараз там лише рядок тексту) | GPT-Image з прозорим фоном |
| F | іконки (розділ 3) | різні | вкладка, домашній екран, PWA | **не генерувати**, растеризувати наявний `logo-mark.svg` |

**Портрети музикантів AI не генерує.** Це реальні люди: згенероване «фото» вводить в оману, а для карток уже є фото з Вікіпедії з кредитами (`Image.credit`). Якщо фото немає, у картку йде монограма з ініціалами, як у `ImageGallery.tsx:30-32`.

## 3. Промпти для GPT-Image

### Як генерувати

- Модель GPT-Image, `quality: high`, формат PNG.
- GPT-Image видає лише 1024×1024, 1536×1024 або 1024×1536. Для OG генеруй **1536×1024** і обрізай до 1200×630. Головне треба тримати в центральній смузі: зверху і знизу зріжеться приблизно по 10%.
- **Текст на картинці не генеруємо.** GPT-Image пише кирилицю краще за інших, але помиляється в літерах (і, ї, є, ґ, апостроф). Назву, слоган і заголовки накладаємо у Figma чи кодом шрифтом Source Sans 3 (`web/src/design/assets/fonts/`). Для цього в промптах є вимога лишити порожнє місце.
- Промпти англійською: так GPT-Image точніше тримає стиль. Опис кожного — українською.

### Спільний стильовий блок

Додавай його в кінець кожного промпту з A–E:

```
Style: "Night map of sound". Calm, minimal, editorial flat vector illustration, not photorealistic.
Palette strictly: deep navy night background #151c27, slate surfaces #222b3b and #2e394c,
muted grid lines #617482 at low opacity, warm amber glow #ffbd60 as the only strong accent,
soft cream highlights #fff1cb, a tiny touch of soft pink #fd9caa at most.
Motifs: a faint coordinate grid, thin amber sound-wave lines made of fine vertical bars,
small glowing map pins like radio signals at night.
No text, no letters, no numbers, no logos, no watermark, no people, no faces, no musical notes clip-art,
no national flags, no gradients from rainbow colors, no 3D render look.
```

### A. `og-default.png`: головна

Нічна карта України зі звуковими сигналами. Справа лишається темне місце під лого і слоган «Слухайте міста України.».

```
Wide 3:2 composition. A dark night map of Ukraine seen from above, drawn only as a thin amber outline
of the country border (#ffbd60) and faint slate region lines, sitting on the left two thirds of the frame.
Across the map, a dozen small glowing amber pins at city locations, each emitting a soft circular ripple,
like sound signals on a radar. One long horizontal amber sound wave made of fine vertical bars
runs through the middle of the frame, rising and falling, passing behind the map.
The right third of the frame is calm, empty dark navy with only the faint grid, reserved for a logo and a headline.
Keep all important elements inside the central horizontal band (top and bottom 12% will be cropped).
[спільний стильовий блок]
```

Поверх: `logo.svg` бурштиновим + слоган `Слухайте міста України.` кольором `#fff1cb`, справа.

### B. `og-about.png`: «Про проєкт» (+ hero на сторінці)

Карта як атлас із джерелами: сітка, лінії областей, хвиля.

```
Wide 3:2 composition. A calm cartographic study: a large faint coordinate grid on deep navy,
thin slate lines suggesting region borders of a country map, seen partially and cropped at the edges.
In the center-left, a stack of three translucent slate layers slightly offset like map sheets in an atlas,
each with a few amber pins and thin connecting lines, suggesting data sources layered together.
A single thin amber sound wave of fine vertical bars crosses the lower third.
Large empty dark area on the right for a headline.
Keep all important elements inside the central horizontal band (top and bottom 12% will be cropped).
[спільний стильовий блок]
```

Поверх: `Про проєкт «Наші»` + `Інтерактивна карта українських музикантів`. Для hero на сторінці: та сама картинка без тексту, обрізана до 16:9.

### C. `og-suggest.png`: «Запропонувати музиканта»

Порожній пін, що чекає на нового музиканта.

```
Wide 3:2 composition. A dark night map fragment with a faint grid and thin slate region lines.
Several small amber pins glow quietly in the background. In the center-left, one larger map pin
drawn as an empty outlined circle in cream #fff1cb with a soft pulsing amber halo around it,
clearly waiting to be filled, with a small plus shape formed by two short amber strokes inside the circle.
A gentle amber sound wave of fine vertical bars starts from this pin and fades out to the right.
Empty dark space on the right for a headline.
Keep all important elements inside the central horizontal band (top and bottom 12% will be cropped).
[спільний стильовий блок]
```

Поверх: `Запропонуйте музиканта` + `Додайте виконавця до музичної карти України.`

### D. `og-musician-frame.png`: рамка для карток музикантів

Фон, на який сервер накладає реальне фото (зліва), ім'я, місто походження й лого (справа).

```
Wide 3:2 composition, a background frame for a profile card. Deep navy background with a faint coordinate grid.
On the left, a large empty rounded-square area (about 40% of the width, vertically centered) filled with
slightly lighter slate #222b3b and a thin amber outline ring, intentionally blank, a placeholder for a portrait photo.
On the right, calm empty navy space for a name and a caption.
Along the bottom edge, a low thin amber sound wave of fine vertical bars spanning the full width, very subtle.
A few tiny amber pins scattered faintly in the far background.
Nothing inside the left placeholder. Keep all important elements inside the central horizontal band
(top and bottom 12% will be cropped).
[спільний стильовий блок]
```

Після кропу зміряй точні координати плашки й передай їх у серверний рендер карток (розділ 4, крок 3). Якщо фото немає, у плашку йдуть ініціали, як на сторінці.

### E. `not-found.png`: 404

Пін, що загубив сигнал. Генерувати з `background: transparent`, розмір 1536×1024 → 800×600.

```
Transparent background. A single map pin in cream outline #fff1cb, slightly tilted and drifting
off the edge of a small fragment of grid map, with its amber halo broken into a few scattered dashes.
Next to it, a short amber sound wave of fine vertical bars that goes completely flat in the middle,
like a lost radio signal. Small, centered, lots of empty space around. Calm, slightly playful, not sad.
[спільний стильовий блок, без рядка про navy-фон]
```

### Чекліст перед тим, як брати картинку

- немає жодної літери чи цифри (GPT-Image іноді малює «підписи» на картах);
- контур України повний, з Кримом (A): GPT-Image часто малює кордони неточно. Тоді з генерації бери тільки фон, а контур накладай вектором з `contracts/geo/ukraine-outline.geojson`;
- місце під текст справді порожнє;
- після кропу 1200×630 нічого важливого не зрізано;
- вага PNG не більша за 1 МБ (за потреби в JPG/WebP ~85%). Facebook не любить важкі прев'ю, а Telegram кешує перше.

## 4. Що ще зробити з візуалу (по пріоритету)

1. **Статичні мета-теги в `web/index.html`** (швидко, дає прев'ю для всіх адрес). Домен у репо лише плейсхолдер `nashi.example`, тому `SITE_URL` треба взяти в замовника:

   ```html
   <meta name="description" content="Інтерактивна карта українських музикантів: де народилися і де заснувалися гурти. Слухайте фрагменти просто з карти." />
   <meta name="theme-color" content="#151c27" />
   <link rel="icon" href="/favicon.ico" sizes="32x32" />
   <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
   <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
   <link rel="manifest" href="/site.webmanifest" />
   <meta property="og:type" content="website" />
   <meta property="og:site_name" content="Наші" />
   <meta property="og:locale" content="uk_UA" />
   <meta property="og:title" content="Наші. Музична карта України" />
   <meta property="og:description" content="Слухайте міста України." />
   <meta property="og:image" content="SITE_URL/og/og-default.png" />
   <meta property="og:image:width" content="1200" />
   <meta property="og:image:height" content="630" />
   <meta property="og:image:alt" content="Нічна карта України з бурштиновими звуковими сигналами" />
   <meta name="twitter:card" content="summary_large_image" />
   ```

   `og:image` має бути абсолютною адресою. Картинки класти у `web/public/og/`.

2. **Іконки з `logo-mark.svg`** (не AI: вектор уже є, генерація його спотворить). Кладуться у `web/public/`:

   | Файл | Розмір | Примітка |
   |---|---|---|
   | `favicon.ico` | 16, 32, 48 | хвиля на темній плашці `#151c27`: зараз тонкий бурштиновий штрих на прозорому погано видно на світлій вкладці |
   | `favicon.svg` | вектор | перенести з `src/design/assets/` у `public/`, щоб адреса не залежала від збірки; додати темну плашку або `@media (prefers-color-scheme)` |
   | `apple-touch-icon.png` | 180×180 | непрозорий фон `#151c27`, без заокруглень (iOS округлить сам) |
   | `icon-192.png`, `icon-512.png` | 192, 512 | для manifest |
   | `icon-maskable-512.png` | 512 | хвиля в межах центральних 80% (safe zone) |

   На 16 px штрих `stroke-width: 2` при viewBox 32 стає товщиною 1 px і розмивається. Для 16/32 варто зробити версію зі штрихом 3.
   `site.webmanifest`: `name: "Наші"`, `short_name: "Наші"`, `theme_color` і `background_color` `#151c27`, `display: standalone`, `lang: uk`.

3. **Серверні мета-теги та OG-картки для `/m/:slug`** (найбільший виграш для шерінгу музикантів, потрібен бекенд). Рекомендований шлях: nginx віддає `/m/` через бекенд, а бекенд вставляє в `index.html` реальні `title`, `description`, `og:title`, `og:image`, `canonical`. Картку генерує сервер: рамка D + фото з `images[0]` (або ініціали) + ім'я + місто. Генерувати її один раз, класти в S3 і перегенеровувати при зміні музиканта (є подія `ArtistChangedEvent`). Альтернатива — пререндер. Виходить дорожче в підтримці, бо музиканти додаються з модерації.

   **Рамка D готова:** `docs/assets/og/musician-frame.png`, 1200×630, без тексту (рендер — `web/scripts/og-render.mjs`).
   Плашка під фото, виміряна на готовому файлі за бурштиновими пікселями кільця: зовнішній край кільця
   `x 58–476, y 83–504` (419×422), товщина кільця близько 3 px, радіус заокруглення близько 37 px. Фото вписувати в
   `x 62–472, y 87–500` з тим самим радіусом. Права частина вільна під ім'я й місто: `x ≥ 540`, `y 90–500`. Хвиля
   внизу займає `y ≈ 530–600`, на неї текст не ставити.

4. **JSON-LD на сторінці музиканта**, теж із сервера: `MusicGroup` (гурт) або `Person` (виконавець) з `name`, `image`, `description`, `sameAs` (посилання на платформи й Вікіпедію), `foundingLocation` / `birthPlace`. Для `/`: `WebSite` + `Organization` з `logo`.

5. **`robots.txt` і `sitemap.xml`.** Це не візуал, але без них решта індексується погано. Sitemap генерує бекенд зі списку опублікованих музикантів.

6. **Hero для «Про проєкт» і ілюстрація 404** (картинки B і E). Зараз обидві сторінки містять лише текст і кнопку.

7. **Lighthouse:** додати в `web/lighthouserc.json` перевірку `"categories:seo": ["error", {"minScore": 0.9}]` для всіх трьох адрес, щоб мета-теги не зникли непомітно.

8. **Розмір головного фото музиканта — перевірити.** Портрет вантажиться з `image.url` (`ImageGallery.tsx:22`), а у фікстурах це пряма адреса Wikimedia, яка може бути оригіналом на кілька мегабайт. Якщо так, це б'є по LCP. Тоді варто брати thumb потрібної ширини (Wikimedia віддає `/thumb/.../800px-...`) або додати `srcset`. Ще не перевірено на реальних даних.

## 5. Відкриті питання до замовника

- Продакшен-домен (у репо поки `nashi.example`).
- Хто робить накладання тексту на OG (A–C): дизайнер у Figma чи один раз скриптом.
- Чи готовий бекенд узяти рендер мета-тегів і карток для `/m/:slug` (п. 3). Без цього посилання на музикантів показуватимуть загальне прев'ю A.
