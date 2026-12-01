# Передача дизайну «Наші V2»

Згенеровано 2026-11-25T19:31:02.853Z. Версія студії `c0aadc2ac0a1c9b5547df253d75f05e354962bd2`.

| Рішення | Варіант | Стан |
| --- | --- | --- |
| identity | nichna-karta | Затверджено |
| map.basemap | night | Затверджено |
| map.initial-view | UKRAINE | Затверджено |
| map.aggregation | DOTS_PIN | Затверджено |
| map.pin | AVATAR_RING | Затверджено |
| map.cluster | BUBBLE_COUNT | Затверджено |
| map.pin-morph | BUBBLE | Запропоновано |
| map.pin-badge | LINE_SURFACE | Запропоновано |
| map.origin-notice | LEGEND_BAR | Затверджено |
| audio.mobile-trigger | TAP_PREVIEW_AND_PLAY | Затверджено |
| audio.desktop-hover | EQUALIZER_BADGE | Затверджено |
| audio.player | IN_CARD | Затверджено |
| musician.preview | FLOATING_CARD | Затверджено |
| musician.page | EDITORIAL | Затверджено |
| like.button | HEART_BURST | Затверджено |
| filters.region | SHEET_LIST | Затверджено |
| submission.form | WIZARD | Затверджено |
| nav.structure | TOP_BAR_MENU | Затверджено |
| onboarding | NONE | Затверджено |

## Готовність до передачі

Це пакет пропозицій. Продукт застосовує погоджені рішення за розділом 7 контрактів.

- ⚠️ map.pin-morph — НЕ ЗАТВЕРДЖЕНО
- ⚠️ map.pin-badge — НЕ ЗАТВЕРДЖЕНО

## Відмінності від початкової конфігурації

- identity · atlas / обрано nichna-karta
- map.basemap · light-minimal / обрано night
- map.aggregation · REGION_PLACE_PIN / обрано DOTS_PIN
- map.origin-notice · PERSISTENT_CHIP / обрано LEGEND_BAR
- audio.desktop-hover · RING_PROGRESS / обрано EQUALIZER_BADGE
- audio.player · MINI_BAR / обрано IN_CARD
- musician.page · HERO / обрано EDITORIAL
- submission.form · SINGLE_PAGE / обрано WIZARD
- nav.structure · MAP_ONLY_SHEETS / обрано TOP_BAR_MENU

## identity

### Візуальний напрям

**Нічна карта звуку** · технічний ID `nichna-karta`

Бурштинові позначки на темному тлі, як індикатори на звуковому пульті.

Перевірте обкладинку, карту, профіль та форму на мобільному і широкому екранах. Дизайн-токени, локальні шрифти й знаки додано до пакета.

Параметри `{}`.

Перевага. Окремий виконавець відразу привертає увагу.

Обмеження. Темну карту складніше читати на сонці.

Погодження · Bohdan Levkovych · 2026-11-25

A-01 · Навігація, кнопки й маркери повторюють блиск і градієнти Frutiger Aero. На телефоні та сама палітра поєднує шторку з картою.

- [Телефон](screens/identity/nichna-karta--mobile.png)
- [Комп’ютер](screens/identity/nichna-karta--desktop.png)

## map.basemap

### Основа карти

**Нічне місто** · технічний ID `night`

Темно-синя суша, холодна вода й освітлені вулиці.

Стиль MapLibre містить території, воду, дороги, підписи місць і межі України. Підставте адресу TileJSON та шаблон гліфів під час конфігурації продукту.

Параметри `{}`.

Перевага. Світлі маркери виразні на темній карті.

Обмеження. Контур дрібного села складніше побачити на сонці.

Погодження · Bohdan Levkovych · 2026-11-25

A-02 · Стиль dataviz-light бере name:uk, а за його відсутності показує основну назву. Вода і рослинність мають різні кольори.

A-03 · Фронтенд додає GeoJSON державного контуру. Візуальне представлення території залежить також від шарів тайлового провайдера.

- [Телефон](screens/map.basemap/night--mobile.png)
- [Комп’ютер](screens/map.basemap/night--desktop.png)

## map.initial-view

### Перше відкриття карти

**Уся Україна** · технічний ID `UKRAINE`

Карта відкриває всі області, Київ, Крим і Севастополь — без кнопки «Біля мене».

Камера охоплює межі України. Кнопок «+ / −» нема: люди наближають карту двома пальцями, коліщатком, подвійним дотиком або клавішами «+ / −» на карті.

Параметри `{}`.

Перевага. Відразу видно географію всієї колекції.

Обмеження. До свого міста потрібно наблизитися (дотик по цяточках міста наближає до нього).

Погодження · Bohdan Levkovych · 2026-11-30 (заміна `UKRAINE_WITH_NEAR_ME_PROMPT`, затвердженої 2026-11-25; D-95 плану `docs/plans/2026-11-30-02-map-dots-radio-plan.md`)

## map.aggregation

### Від області до музиканта

**Сузір’я цяточок** · технічний ID `DOTS_PIN`

Кожен музикант — цяточка на огляді; біля міста цяточки вибулькують у піни з аватарками.

Два рівні: до порогу `placeMaxZoom` (10) — цяточки кольору акценту з обвідкою кольору поверхні (WebGL, без DOM-маркерів), від порогу — піни й кластери пінів, що «вибулькують» з анімацією. Дотик по цяточках наближає карту до міста. Кількості на карті не показано.

Параметри `{}`.

Перевага. Видно, де живе музика, без чисел і бульбашок.

Обмеження. Точну кількість на огляді не показано.

Погодження · Bohdan Levkovych · 2026-11-30 (заміна `CHOROPLETH_PLACE_PIN`, затвердженої 2026-11-25; D-91…D-94 плану `docs/plans/2026-11-30-02-map-dots-radio-plan.md`)

## map.pin

### Позначка музиканта

**Портрет у кільці** · технічний ID `AVATAR_RING`

Портрет або ініціали всередині круглого маркера.

Пін доступний із клавіатури, має ім’я виконавця й індикатор аудіо. Порожній портрет замінюють ініціали.

Параметри `{}`.

Перевага. Легко впізнати виконавця з фотографією.

Обмеження. Без фотографії кілька виконавців можуть мати однакові ініціали.

Погодження · Bohdan Levkovych · 2026-11-25

A-01 · Навігація, кнопки й маркери повторюють блиск і градієнти Frutiger Aero. На телефоні та сама палітра поєднує шторку з картою.

A-10 · Маркер оголошує «Дмитро Антонюк та ще 108». Натискання відкриває прокручуваний список, де для вибору конкретного артиста потрібна друга дія.

A-21 · Окремий маркер називає артиста, а стек також повідомляє кількість інших людей і дію. Бульбашки мають доступну назву для наближення.

- [Телефон](screens/map.pin/AVATAR_RING--mobile.png)
- [Комп’ютер](screens/map.pin/AVATAR_RING--desktop.png)

## map.cluster

### Кількість на карті

**Лише кількість** · технічний ID `BUBBLE_COUNT`

Компактне коло показує кількість музикантів.

Кількість відображається на маркері. Натискання відкриває наступний рівень географічної деталізації.

Параметри `{}`.

Перевага. Залишає більше місця для сусідніх областей.

Обмеження. Для назви потрібно вибрати область.

Погодження · Bohdan Levkovych · 2026-11-25

A-09 · Supercluster підсумовує людей у точках. Кругла кнопка показує скорочене число для великих груп і наближає карту.

A-10 · Маркер оголошує «Дмитро Антонюк та ще 108». Натискання відкриває прокручуваний список, де для вибору конкретного артиста потрібна друга дія.

A-21 · Окремий маркер називає артиста, а стек також повідомляє кількість інших людей і дію. Бульбашки мають доступну назву для наближення.

- [Телефон](screens/map.cluster/BUBBLE_COUNT--mobile.png)
- [Комп’ютер](screens/map.cluster/BUBBLE_COUNT--desktop.png)

## map.pin-morph

### Перетікання цяточки в пін

**Бульбашка** · технічний ID `BUBBLE`

Цяточка набухає й розкривається бульбашкою в пін з аватаркою, тоді осідає.

Лише в DOTS_PIN: на порозі міста піни, що мають місце, перетікають зі своїх цяточок і назад. Перший кадр збігається з цяточкою, анімуються лише transform і opacity (IRIS — ще кругла маска); за prefers-reduced-motion цяточка й пін просто міняються.

Параметри `{}`.

Перевага. Найдешевша анімація для слабких телефонів, читається навіть на 44 px.

Обмеження. Схожа на звичні «вибухові» появи маркерів.

Примітка · Пропозиція: BUBBLE (D-114). Варіанти можна порівняти в дизайн-адмінці (лише в режимі розробки).

A-09 · Supercluster підсумовує людей у точках. Кругла кнопка показує скорочене число для великих груп і наближає карту.

## map.pin-badge

### Позначка дисципліни на піні

**Лінія на поверхні** · технічний ID `LINE_SURFACE`

Маленький кружок кольору поверхні в куті кільця, лінійний значок дисципліни чорнилом: нота, пензель, бюст, циркуль, маска, хлопавка, книга, екран.

Лише на пінах з аватаркою, не на цяточках: значок основної дисципліни митця (D-146, узагальнює ноту D-135) у куті кільця, з однієї таблиці «дисципліна → значок». Значок декоративний, дисципліну називає доступна назва піна.

Параметри `{}`.

Перевага. Спокійно, видно в обох темах і не сперечається з аватаркою.

Обмеження. На світлій карті кружок поверхні найменш помітний.

Примітка · Пропозиція: LINE_SURFACE (D-146, D-148; узагальнює ноту D-135). Варіанти можна порівняти на /design-admin у режимі розробки.

A-21 · Окремий маркер називає артиста, а стек також повідомляє кількість інших людей і дію. Бульбашки мають доступну назву для наближення.

## map.origin-notice

### Пояснення походження

**Смуга легенди** · технічний ID `LEGEND_BAR`

Під картою постійно видно повний текст пояснення.

Пояснення походження постійно доступне на карті, у картці та у профілі музиканта.

Параметри `{}`.

Перевага. Значення позначки зрозуміле без дотику.

Обмеження. На вузькому екрані легенда займає кілька рядків.

Погодження · Bohdan Levkovych · 2026-11-25

A-11 · У картці гурту «999» видно Львів та тип «Гурт». На оглядовій карті відсутня постійна легенда, яка пояснює зв’язок між містом і артистом.

- [Телефон](screens/map.origin-notice/LEGEND_BAR--mobile.png)
- [Комп’ютер](screens/map.origin-notice/LEGEND_BAR--desktop.png)

## audio.mobile-trigger

### Жест для прослуховування

**Звук одним дотиком** · технічний ID `TAP_PREVIEW_AND_PLAY`

Дотик відкриває картку та запускає фрагмент. Повторний дотик ставить його на паузу.

Одночасно звучить один локальний фрагмент. Перемикання виконавця зупиняє попередній запис. Утримання для LONG_PRESS_PLAY триває 400 мс.

Параметри `{}`.

Перевага. Музику можна почути одразу.

Обмеження. Випадковий дотик теж запускає звук.

Погодження · Bohdan Levkovych · 2026-11-25

A-14 · Картка веде у профіль. Розділ «Слухати» у профілі пропонує джерела залежно від матеріалів артиста, а радіо має окремий маршрут.

- [Телефон](screens/audio.mobile-trigger/TAP_PREVIEW_AND_PLAY--mobile.png)
- [Комп’ютер](screens/audio.mobile-trigger/TAP_PREVIEW_AND_PLAY--desktop.png)

## audio.desktop-hover

### Наведення на позначку

**Еквалайзер** · технічний ID `EQUALIZER_BADGE`

Під час відтворення біля активної позначки рухаються три смужки.

Наведення запускає фрагмент після затримки 250 мс. Вихід за межі позначки завершує прослуховування.

Параметри `{}`.

Перевага. Помітно, який виконавець зараз звучить.

Обмеження. Смужки показують активність без точної тривалості.

Погодження · Bohdan Levkovych · 2026-11-25

A-14 · Картка веде у профіль. Розділ «Слухати» у профілі пропонує джерела залежно від матеріалів артиста, а радіо має окремий маршрут.

A-21 · Окремий маркер називає артиста, а стек також повідомляє кількість інших людей і дію. Бульбашки мають доступну назву для наближення.

- [Телефон](screens/audio.desktop-hover/EQUALIZER_BADGE--mobile.png)
- [Комп’ютер](screens/audio.desktop-hover/EQUALIZER_BADGE--desktop.png)

## audio.player

### Керування звуком

**Програвач у картці** · технічний ID `IN_CARD`

Назва фрагмента, пауза й вибір наступного запису розміщені поруч із виконавцем.

Керування охоплює запуск, паузу, продовження та зміну доступного фрагмента. Підпис містить джерело аудіо.

Параметри `{}`.

Перевага. Зв’язок звуку з виконавцем очевидний.

Обмеження. Закриття картки прибирає керування зі сцени.

Погодження · Bohdan Levkovych · 2026-11-25

A-14 · Картка веде у профіль. Розділ «Слухати» у профілі пропонує джерела залежно від матеріалів артиста, а радіо має окремий маршрут.

- [Телефон](screens/audio.player/IN_CARD--mobile.png)
- [Комп’ютер](screens/audio.player/IN_CARD--desktop.png)

## musician.preview

### Картка на карті

**Плаваюча картка** · технічний ID `FLOATING_CARD`

Пін (або рядок стопки пінів) одразу відкриває повний профіль митця в модальному вікні поверх карти: той самий вміст, що на сторінці `/m/:slug`. На комп’ютері вікно по центру, до 880 px завширшки й 90 dvh заввишки; на телефоні — від верхньої смуги до низу з відступами 8 px, radius 24. Вміст прокручується всередині вікна. Закривають круглий хрестик 44×44 у правому верхньому куті («Закрити»), Esc і клік по затемненню; кнопок «Відкрити профіль» і текстової «Закрити» нема. Фокус заходить у вікно й повертається на пін.

Параметри `{}`.

Перевага. Увесь профіль видно, не залишаючи карти.

Обмеження. Поки вікно відкрите, карта лише проглядає крізь затемнення.

Погодження · Bohdan Levkovych · 2026-11-30 (заміна `BOTTOM_SHEET`, затвердженої 2026-11-25; задача 5 плану `docs/plans/2026-11-30-01-diia-redesign-plan.md`)

## musician.page

### Сторінка музиканта

**Журнальна сторінка** · технічний ID `EDITORIAL`

Ім’я та біографія відкривають сторінку, поруч розміщено портрет і підпис автора.

Профіль містить біографію, місце походження, матеріали, посилання й атрибуцію фото та тексту. Повернення відновлює контекст карти.

Параметри `{}`.

Перевага. Біографію легко читати послідовно.

Обмеження. До музичних матеріалів треба прокрутити сторінку.

Погодження · Bohdan Levkovych · 2026-11-25

A-12 · Мобільна картка «999» з’являється внизу поверх карти. Кнопка «Переглянути профіль» відкриває окрему сторінку.

A-15 · Профіль «999» містить місто, короткі факти, біографію з посиланнями на Вікіпедію та ліцензію. Для доступних матеріалів сторінка має окремі розділи.

A-16 · Сторінка показує посилання на карту, джерела та платформи, але користувач не може додати лайк артисту.

- [Телефон](screens/musician.page/EDITORIAL--mobile.png)
- [Комп’ютер](screens/musician.page/EDITORIAL--desktop.png)

## like.button

### Лайки

**Серце** · технічний ID `HEART_BURST`

Кожен дотик додає лайк і піднімає «+1» над серцем.

Кожне натискання збільшує локальний лічильник. Пакетна фіксація враховує повторні натискання та обмеження частоти.

Параметри `{}`.

Перевага. Знайомий символ і явне підтвердження дії.

Обмеження. При частих дотиках анімація привертає увагу.

Погодження · Bohdan Levkovych · 2026-11-25

A-16 · Сторінка показує посилання на карту, джерела та платформи, але користувач не може додати лайк артисту.

- [Телефон](screens/like.button/HEART_BURST--mobile.png)
- [Комп’ютер](screens/like.button/HEART_BURST--desktop.png)

## filters.region

### Фільтр за регіоном

**Список із пошуком** · технічний ID `SHEET_LIST`

Знайдіть область за назвою й відзначте кілька регіонів.

Кілька областей можна поєднати. Застосування оновлює кількість виконавців, скидання відновлює повну вибірку.

Параметри `{}`.

Перевага. Весь перелік доступний у впорядкованій панелі.

Обмеження. Панель займає частину карти.

Погодження · Bohdan Levkovych · 2026-11-25

A-03 · Фронтенд додає GeoJSON державного контуру. Візуальне представлення території залежить також від шарів тайлового провайдера.

A-05 · Ліва скляна панель має ширину 360 px і власне прокручування. Після вибору регіону змінюються результати та камера.

A-06 · Нижче 1024 px кнопки «Фільтри» і «Список» відкривають окремі шторки. Після вибору області на кнопці з’являється кількість умов.

A-07 · Поряд із назвами типів та періодів видно лічильники. Чипи жанрів формують додаткові рядки над кнопкою застосування.

A-08 · Поле «Пошук за ім’ям» стоїть перед переліком фільтрів, а вибір результату переміщує камеру до людини.

- [Телефон](screens/filters.region/SHEET_LIST--mobile.png)
- [Комп’ютер](screens/filters.region/SHEET_LIST--desktop.png)

## submission.form

### Пропозиція музиканта

**Покрокова форма** · технічний ID `WIZARD`

Шість кроків ведуть від імені виконавця до перевірки анкети та згоди.

Контракт 2.10. Валідація на blur і при надсиланні, географічне автодоповнення, 1–5 фото JPEG/PNG/WebP по 10 МБ, локальне зменшення до 2048 px. Після помилки дані збережено для повторної спроби.

Параметри `{}`.

Перевага. Поточний крок підказує, що заповнити далі.

Обмеження. Для редагування попередніх відповідей потрібно повернутися на відповідний крок.

Погодження · Bohdan Levkovych · 2026-11-25

A-17 · Email, стиль і біографія обов’язкові. Вибір міста заповнює координати. Учасники, соціальні мережі й демотреки мають окремі необов’язкові секції.

A-18 · Глобальний віджет читає стан завантаження і дає змогу побачити результат, коли користувач уже перейшов на інший екран.

A-19 · Великий екран показує окремі пункти «Артисти», «Події», «Радіо», «Новини». Нижня навігація телефону та вибір між артистом і подією повторюють ширший обсяг V1.

- [Телефон](screens/submission.form/WIZARD--mobile.png)
- [Комп’ютер](screens/submission.form/WIZARD--desktop.png)

## nav.structure

### Розділи застосунку

**Верхнє меню** · технічний ID `TOP_BAR_MENU`

Розділи відкриваються з меню в шапці карти.

З карти доступні список і форма. Повернення дає продовжити перегляд виконавців.

Параметри `{}`.

Перевага. Для карти лишається більше місця.

Обмеження. Для переходу між розділами потрібен додатковий дотик.

Погодження · Bohdan Levkovych · 2026-11-25

A-05 · Ліва скляна панель має ширину 360 px і власне прокручування. Після вибору регіону змінюються результати та камера.

A-06 · Нижче 1024 px кнопки «Фільтри» і «Список» відкривають окремі шторки. Після вибору області на кнопці з’являється кількість умов.

A-13 · Параметр ?artist=999 одразу відкриває картку гурту. У профілі посилання «Показати на карті» повертає до цієї самої точки.

A-19 · Великий екран показує окремі пункти «Артисти», «Події», «Радіо», «Новини». Нижня навігація телефону та вибір між артистом і подією повторюють ширший обсяг V1.

- [Телефон](screens/nav.structure/TOP_BAR_MENU--mobile.png)
- [Комп’ютер](screens/nav.structure/TOP_BAR_MENU--desktop.png)

## onboarding

### Перше знайомство

**Одразу до карти** · технічний ID `NONE`

Перший екран показує музикантів, регіони й пояснення геомітки.

Початковий перегляд використовує обраний варіант. Пояснення походження лишається доступним після проходження підказок.

Параметри `{}`.

Перевага. Можна відразу досліджувати міста.

Обмеження. Жест для прослуховування треба знайти самостійно.

Погодження · Bohdan Levkovych · 2026-11-25

A-04 · Карта стартує з фіксованого центру й zoom 6. На вузькому екрані частина території виходить за краї видимої ділянки.

A-11 · У картці гурту «999» видно Львів та тип «Гурт». На оглядовій карті відсутня постійна легенда, яка пояснює зв’язок між містом і артистом.

A-19 · Великий екран показує окремі пункти «Артисти», «Події», «Радіо», «Новини». Нижня навігація телефону та вибір між артистом і подією повторюють ширший обсяг V1.

- [Телефон](screens/onboarding/NONE--mobile.png)
- [Комп’ютер](screens/onboarding/NONE--desktop.png)

## Наскрізні сценарії

- [map-to-musician/01-ukraine--mobile](screens/flows/map-to-musician/01-ukraine--mobile.png)
- [map-to-musician/02-region--mobile](screens/flows/map-to-musician/02-region--mobile.png)
- [map-to-musician/03-places--mobile](screens/flows/map-to-musician/03-places--mobile.png)
- [map-to-musician/04-lviv--mobile](screens/flows/map-to-musician/04-lviv--mobile.png)
- [map-to-musician/05-pins--mobile](screens/flows/map-to-musician/05-pins--mobile.png)
- [map-to-musician/06-audio--mobile](screens/flows/map-to-musician/06-audio--mobile.png)
- [map-to-musician/07-preview--mobile](screens/flows/map-to-musician/07-preview--mobile.png)
- [map-to-musician/08-profile--mobile](screens/flows/map-to-musician/08-profile--mobile.png)
- [map-to-musician/09-likes--mobile](screens/flows/map-to-musician/09-likes--mobile.png)
- [map-to-musician/10-return--mobile](screens/flows/map-to-musician/10-return--mobile.png)
- [suggest-musician/01-navigation--mobile](screens/flows/suggest-musician/01-navigation--mobile.png)
- [suggest-musician/02-form--mobile](screens/flows/suggest-musician/02-form--mobile.png)
- [suggest-musician/03-validation--mobile](screens/flows/suggest-musician/03-validation--mobile.png)
- [suggest-musician/04-origin--mobile](screens/flows/suggest-musician/04-origin--mobile.png)
- [suggest-musician/05-music--mobile](screens/flows/suggest-musician/05-music--mobile.png)
- [suggest-musician/06-links--mobile](screens/flows/suggest-musician/06-links--mobile.png)
- [suggest-musician/07-photo--mobile](screens/flows/suggest-musician/07-photo--mobile.png)
- [suggest-musician/08-review--mobile](screens/flows/suggest-musician/08-review--mobile.png)
- [suggest-musician/09-sending--mobile](screens/flows/suggest-musician/09-sending--mobile.png)
- [suggest-musician/10-error-413--mobile](screens/flows/suggest-musician/10-error-413--mobile.png)
- [suggest-musician/11-replace-photo--mobile](screens/flows/suggest-musician/11-replace-photo--mobile.png)
- [suggest-musician/12-success--mobile](screens/flows/suggest-musician/12-success--mobile.png)
- [map-to-musician/01-ukraine--desktop](screens/flows/map-to-musician/01-ukraine--desktop.png)
- [map-to-musician/02-region--desktop](screens/flows/map-to-musician/02-region--desktop.png)
- [map-to-musician/03-places--desktop](screens/flows/map-to-musician/03-places--desktop.png)
- [map-to-musician/04-lviv--desktop](screens/flows/map-to-musician/04-lviv--desktop.png)
- [map-to-musician/05-pins--desktop](screens/flows/map-to-musician/05-pins--desktop.png)
- [map-to-musician/06-audio--desktop](screens/flows/map-to-musician/06-audio--desktop.png)
- [map-to-musician/07-preview--desktop](screens/flows/map-to-musician/07-preview--desktop.png)
- [map-to-musician/08-profile--desktop](screens/flows/map-to-musician/08-profile--desktop.png)
- [map-to-musician/09-likes--desktop](screens/flows/map-to-musician/09-likes--desktop.png)
- [map-to-musician/10-return--desktop](screens/flows/map-to-musician/10-return--desktop.png)
- [suggest-musician/01-navigation--desktop](screens/flows/suggest-musician/01-navigation--desktop.png)
- [suggest-musician/02-form--desktop](screens/flows/suggest-musician/02-form--desktop.png)
- [suggest-musician/03-validation--desktop](screens/flows/suggest-musician/03-validation--desktop.png)
- [suggest-musician/04-origin--desktop](screens/flows/suggest-musician/04-origin--desktop.png)
- [suggest-musician/05-music--desktop](screens/flows/suggest-musician/05-music--desktop.png)
- [suggest-musician/06-links--desktop](screens/flows/suggest-musician/06-links--desktop.png)
- [suggest-musician/07-photo--desktop](screens/flows/suggest-musician/07-photo--desktop.png)
- [suggest-musician/08-review--desktop](screens/flows/suggest-musician/08-review--desktop.png)
- [suggest-musician/09-sending--desktop](screens/flows/suggest-musician/09-sending--desktop.png)
- [suggest-musician/10-error-413--desktop](screens/flows/suggest-musician/10-error-413--desktop.png)
- [suggest-musician/11-replace-photo--desktop](screens/flows/suggest-musician/11-replace-photo--desktop.png)
- [suggest-musician/12-success--desktop](screens/flows/suggest-musician/12-success--desktop.png)
