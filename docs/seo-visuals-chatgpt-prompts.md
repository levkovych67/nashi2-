# Промпти для ChatGPT: OG-картинки та 404

Готові до вставки. Стильовий блок уже вшитий у кожен промпт. Опис картинок і що накладати поверх — `docs/seo-visuals.md`.

Як генерувати:
- A–D роби в одному чаті, по черзі: так серія вийде в одному стилі. E — у новому чаті.
- Якщо на картинці з'явилися літери чи цифри, напиши в тому ж чаті: `Same image, remove all text, letters and numbers.`
- Завантажуй оригінал (1536×1024). Обрізку до 1200×630 і накладання тексту зробимо окремо.

## A. og-default (головна)

```
Generate a landscape image, 3:2, 1536x1024.

A dark night map of Ukraine seen from above, drawn only as a thin amber outline of the country border (#ffbd60) and faint slate region lines, placed on the left two thirds of the frame. Across the map, about a dozen small glowing amber pins at city locations, each emitting a soft circular ripple, like sound signals on a radar. One long horizontal amber sound wave made of fine vertical bars runs through the middle of the frame, rising and falling, passing behind the map. The right third of the frame is calm, empty dark navy with only a faint grid, reserved for a logo and a headline. Keep all important elements inside the central horizontal band: the top and bottom 12% will be cropped.

Style: "Night map of sound". Calm, minimal, editorial flat vector illustration, not photorealistic. Palette strictly: deep navy night background #151c27, slate surfaces #222b3b and #2e394c, muted grid lines #617482 at low opacity, warm amber glow #ffbd60 as the only strong accent, soft cream highlights #fff1cb, a tiny touch of soft pink #fd9caa at most. Motifs: a faint coordinate grid, thin amber sound-wave lines made of fine vertical bars, small glowing map pins like radio signals at night.
No text, no letters, no numbers, no logos, no watermark, no people, no faces, no musical-note clip art, no flags, no rainbow gradients, no 3D render look.
```

## B. og-about («Про проєкт» + hero сторінки)

```
Generate a landscape image, 3:2, 1536x1024, in the same style as the previous one.

A calm cartographic study: a large faint coordinate grid on deep navy, thin slate lines suggesting region borders of a country map, seen partially and cropped at the edges. In the center-left, a stack of three translucent slate layers slightly offset like map sheets in an atlas, each with a few amber pins and thin connecting lines, suggesting data sources layered together. A single thin amber sound wave of fine vertical bars crosses the lower third. Large empty dark area on the right for a headline. Keep all important elements inside the central horizontal band: the top and bottom 12% will be cropped.

Style: "Night map of sound". Calm, minimal, editorial flat vector illustration, not photorealistic. Palette strictly: deep navy night background #151c27, slate surfaces #222b3b and #2e394c, muted grid lines #617482 at low opacity, warm amber glow #ffbd60 as the only strong accent, soft cream highlights #fff1cb, a tiny touch of soft pink #fd9caa at most. Motifs: a faint coordinate grid, thin amber sound-wave lines made of fine vertical bars, small glowing map pins like radio signals at night.
No text, no letters, no numbers, no logos, no watermark, no people, no faces, no musical-note clip art, no flags, no rainbow gradients, no 3D render look.
```

## C. og-suggest («Запропонувати музиканта»)

```
Generate a landscape image, 3:2, 1536x1024, in the same style as the previous ones.

A dark night map fragment with a faint grid and thin slate region lines. Several small amber pins glow quietly in the background. In the center-left, one larger map pin drawn as an empty outlined circle in cream #fff1cb with a soft pulsing amber halo around it, clearly waiting to be filled, with a small plus shape formed by two short amber strokes inside the circle. A gentle amber sound wave of fine vertical bars starts from this pin and fades out to the right. Empty dark space on the right for a headline. Keep all important elements inside the central horizontal band: the top and bottom 12% will be cropped.

Style: "Night map of sound". Calm, minimal, editorial flat vector illustration, not photorealistic. Palette strictly: deep navy night background #151c27, slate surfaces #222b3b and #2e394c, muted grid lines #617482 at low opacity, warm amber glow #ffbd60 as the only strong accent, soft cream highlights #fff1cb, a tiny touch of soft pink #fd9caa at most. Motifs: a faint coordinate grid, thin amber sound-wave lines made of fine vertical bars, small glowing map pins like radio signals at night.
No text, no letters, no numbers, no logos, no watermark, no people, no faces, no musical-note clip art, no flags, no rainbow gradients, no 3D render look.
```

## D. og-musician-frame (рамка картки музиканта)

```
Generate a landscape image, 3:2, 1536x1024, in the same style as the previous ones. It is a background frame for a profile card.

Deep navy background with a faint coordinate grid. On the left, a large empty rounded-square area, about 40% of the image width, vertically centered, filled with slightly lighter slate #222b3b and outlined with a thin amber ring. It is intentionally blank: a placeholder where a portrait photo will be placed later. Nothing inside it. On the right, calm empty navy space for a name and a caption. Along the bottom edge, a low, thin, very subtle amber sound wave of fine vertical bars spanning the full width. A few tiny amber pins scattered faintly in the far background. Keep all important elements inside the central horizontal band: the top and bottom 12% will be cropped.

Style: "Night map of sound". Calm, minimal, editorial flat vector illustration, not photorealistic. Palette strictly: deep navy night background #151c27, slate surfaces #222b3b and #2e394c, muted grid lines #617482 at low opacity, warm amber glow #ffbd60 as the only strong accent, soft cream highlights #fff1cb, a tiny touch of soft pink #fd9caa at most. Motifs: a faint coordinate grid, thin amber sound-wave lines made of fine vertical bars, small glowing map pins like radio signals at night.
No text, no letters, no numbers, no logos, no watermark, no people, no faces, no musical-note clip art, no flags, no rainbow gradients, no 3D render look.
```

## F. Набір UI-іконок (одна картинка, сітка 5×4, новий чат)

Стиль узятий з наявних `web/src/design/assets/icons/*.svg`: контур, сітка 24×24, штрих 2. Чорне на білому, щоб потім чисто векторизувати. Колір на сайті дає `currentColor` через CSS-маску (`web/src/ui/icon.css`).

```
Generate a landscape image, 3:2, 1536x1024: an icon sheet for a website UI.

A grid of 20 icons, 5 columns x 4 rows, evenly spaced, each icon centered in its own invisible square cell of equal size, generous white space between cells. Pure white background (#ffffff), icons in pure black (#000000) only.

Style: one consistent minimal outline icon set, like a professional open-source UI icon library. Each icon designed on a 24x24 grid, monoline stroke of uniform weight (2px at 24px size), round line caps and round joins, no fills, no shading, no gradients, no shadows, no 3D. Simple geometric shapes, optically balanced, same visual size in every cell. Every icon must be clearly readable at 16 pixels.

Icons, left to right, top to bottom:
Row 1: 1 speaker with two sound waves (sound on); 2 speaker with a small x instead of waves (sound off); 3 play triangle; 4 stop square; 5 heart (like).
Row 2: 6 map pin with a small circle inside; 7 locate-me crosshair: a circle with four short ticks and a dot in the center; 8 plus (zoom in); 9 minus (zoom out); 10 four corner brackets pointing outward (fit whole view).
Row 3: 11 x (close); 12 three horizontal lines (menu); 13 three horizontal slider lines with a small circle knob on each at different positions (filters); 14 square with an arrow leaving its top-right corner (external link); 15 folded paper map with three panels (show on map).
Row 4: 16 map pin with a plus inside instead of the circle (suggest a musician); 17 letter-free info symbol: a circle with a short vertical line and a dot above it; 18 rounded rectangle with a play triangle inside (video); 19 picture frame with a small mountain and a sun (photos); 20 circular arrow (retry).

No text, no labels, no numbers, no letters anywhere, no grid lines, no cell borders, no watermark.
```

### F2. Брендований варіант (рекомендований)

Верхній промпт дає нейтральний набір, що не відрізняється від стандартних бібліотек. F2 прив'язує іконки до айдентики «Нічна карта звуку» трьома прийомами і при цьому лишає їх упізнаваними:
- **імпульс** із логотипа (`logo-mark.svg`: рівна лінія → гострий пік → глибока западина → менший пік → рівна лінія) у звукових іконках;
- **кільце сигналу**: дві короткі дуги над пінами, як у кільця «є фрагмент» на карті;
- **розрив сигналу**: у кожному замкненому контурі один маленький проміжок угорі справа.

Іконки «закрити», «меню», «плюс» і «мінус» лишаються стандартними, бо їх мають читати миттєво. Колір в іконку не закладається: сайт фарбує її через CSS-маску одним кольором, тож упізнаваність тримається тільки на формі.

```
Generate a landscape image, 3:2, 1536x1024: a custom icon sheet for a music map website called "Night map of sound".

A grid of 20 icons, 5 columns x 4 rows, evenly spaced, each icon centered in its own invisible square cell of equal size, generous white space between cells. Pure white background (#ffffff), icons in pure black (#000000) only.

Base style: one consistent minimal outline icon set on a 24x24 grid, monoline stroke of uniform weight (2px at 24px size), round line caps and round joins, no fills, no shading, no gradients, no 3D. Same visual size in every cell. Every icon must stay clearly readable at 16 pixels.

Three signature traits make this set unique. Apply them exactly as described per icon:
- PULSE: a short sound-pulse line taken from the brand logo: a flat line that jumps into one sharp tall peak, drops into a deeper sharp valley, rises to a smaller peak, then flattens again. Angular, with sharp but round-joined corners, like a radio signal.
- SIGNAL RING: two short concentric arcs above an object, like a radio signal being emitted.
- SIGNAL BREAK: every closed outline has exactly one small gap (about 1.5 px at 24 px size) at its top-right, like a brief break in a signal. Open shapes and straight lines have no gap.

Icons, left to right, top to bottom:
Row 1: 1 speaker (with signal break) followed by a small PULSE line instead of sound waves (sound on); 2 the same speaker followed by a perfectly flat horizontal line, with one diagonal slash across the whole icon (sound off); 3 play triangle with softly rounded corners and a signal break; 4 rounded stop square with a signal break; 5 heart drawn as one continuous line with a signal break at the top-right.
Row 2: 6 map pin with a small circle inside, the pin outline with a signal break, and a SIGNAL RING above the pin; 7 locate-me: a small solid dot in the center surrounded by a circle made of four arcs separated by gaps, like a scanning radar; 8 plain plus (zoom in); 9 plain minus (zoom out); 10 four corner brackets pointing outward around a tiny dot (fit whole view).
Row 3: 11 plain x (close); 12 three equal horizontal lines (menu); 13 three vertical mixer faders: vertical lines each with a small horizontal knob at a different height, like a sound mixing desk (filters); 14 rounded square with a signal break and an arrow leaving its top-right corner (external link); 15 folded paper map with three panels and a tiny pin on the middle panel (show on map).
Row 4: 16 map pin with a plus inside, a signal break in the pin outline and a SIGNAL RING above it (suggest a musician); 17 circle with a signal break, a short vertical line and a dot above it inside (info); 18 rounded rectangle with a signal break and a play triangle inside (video); 19 picture frame with a signal break, a small mountain and a sun inside (photos); 20 circular arrow whose arc ends in a short PULSE tail before the arrowhead (retry).

No text, no labels, no numbers, no letters anywhere, no grid lines, no cell borders, no watermark.
```

Номери іконок → призначення на сайті (однакові для F і F2):

| № | Файл | Де на сайті |
|---|---|---|
| 1 | `sound.svg` | `SoundToggle`, звук увімкнено (замінює наявну) |
| 2 | `sound-off.svg` | `SoundToggle`, звук вимкнено |
| 3 | `play.svg` | «Слухати фрагмент» у прев'ю й на сторінці |
| 4 | `stop.svg` | «Зупинити» |
| 5 | `heart.svg` | лайк (замінює наявну) |
| 6 | `pin.svg` | місце походження (замінює наявну) |
| 7 | `locate.svg` | «Біля мене» (зараз там `pin`) |
| 8 | `plus.svg` | зум + (зараз намальований CSS) |
| 9 | `minus.svg` | зум − (зараз намальований CSS) |
| 10 | `fit.svg` | «До всієї України» |
| 11 | `close.svg` | закрити шторку/прев'ю |
| 12 | `menu.svg` | меню у верхній панелі |
| 13 | `filters.svg` | «Фільтри» |
| 14 | `external.svg` | зовнішні посилання (платформи, Вікіпедія, кредит фото) |
| 15 | `map.svg` | «Показати на карті» |
| 16 | `pin-plus.svg` | «Запропонувати музиканта» |
| 17 | `info.svg` | «Про проєкт» |
| 18 | `video.svg` | YouTube-відео |
| 19 | `photo.svg` | галерея фото |
| 20 | `retry.svg` | «Спробувати ще раз» при помилці |

Не входять у сітку навмисно:
- favicon та іконки застосунку робляться з `logo-mark.svg`, а не генеруються;
- логотипи платформ (Spotify, YouTube, Apple Music…) — це торгові марки, їх беруть з офіційних наборів (напр. Simple Icons), а не малюють AI.

## E. not-found (404, прозорий фон, новий чат)

```
Generate a landscape image, 3:2, 1536x1024, with a fully transparent background (PNG with alpha). No background color at all.

A single map pin drawn as a cream outline (#fff1cb), slightly tilted and drifting off the edge of a small fragment of grid map, with its amber halo broken into a few scattered dashes. Next to it, a short amber sound wave of fine vertical bars that goes completely flat in the middle, like a lost radio signal. Small and centered, with lots of empty space around. Calm, slightly playful, not sad.

Style: calm, minimal, editorial flat vector illustration, not photorealistic. Colors only: warm amber #ffbd60 as the main accent, cream #fff1cb, slate #617482 for grid lines, a tiny touch of soft pink #fd9caa at most. The illustration will sit on a dark navy page (#151c27), so all lines must be light enough to read on dark.
No text, no letters, no numbers, no "404", no logos, no watermark, no people, no faces, no flags, no 3D render look.
```
