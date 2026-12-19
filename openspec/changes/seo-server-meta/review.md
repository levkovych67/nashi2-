# Perspective review: seo-server-meta

Verdict: PASS

Perspectives: tester, programmer

Reviewed: 2026-12-19, code at `feat/seo-visuals` = `e6ed0c6` (worktree з незакоміченими візуалами)

## Must fix

- [x] [tester, programmer] Виняток у бекенді дає фрагмент «не знайдено» з `noindex` для сторінки, що існує; spec вимагає «без фрагмента», а для контролера немає способу отримати not-found `SeoHead` від сервісу, що кидає - evidence: plan.md 1.4 «ловиться в контролері … і дає фрагмент not-found»; spec seo-page-head «Якщо бекенд … повернув помилку, nginx SHALL віддати сторінку … без фрагмента»; `MusicianMapper.toOrigin` кидає при `origin.region == null` - fix: plan 1.4 — будь-який `RuntimeException` з `headFor`/`render` → WARN і 200 з порожнім тілом; unit-тест: порожнє тіло, без `noindex`. Not-found лише для `NotFoundException`, невалідного slug і шляхів поза маршрутами. - applied: plan Global Constraints, 1.4 (`SeoHeadControllerTest`), spec seo-page-head «Виняток у бекенді на існуючій сторінці», design D3.
- [x] [programmer] Перевірка «Бекенд зупинений» ніколи не падає: після `;` код виходу — від `restart web`, а `200` друкується, але не порівнюється - evidence: plan.md 3.2 Verify, третя команда - fix: окремий скрипт `infra/scripts/seo-backend-down-check.sh` з `trap`, що завжди піднімає бекенд і `web`, і з явними порівняннями коду, часу й тіла. - applied: plan 3.1 (скрипт), 3.2 Verify, Verification.
- [x] [tester] Половина вимоги «не відповів за 2 секунди» нічим не доведена: закритий порт дає миттєву відмову, `proxy_read_timeout` не працює; не перевірено, що 404 лишається 404 при збої підзапиту - evidence: plan.md 0.1 «Недосяжний бекенд — `127.0.0.1:9` (закритий порт…)»; spec «з тим самим HTTP-кодом» - fix: plan 0.1 — «бекенд», що приймає з'єднання й не відповідає (`busybox nc -lk`), перевірки `/about` 200 і `/xyz` 404 без фрагмента з `time_total` < 2.5 с; те саме в скрипті «бекенд зупинений» (3.2) для `/about` і `/xyz`. - applied: plan 0.1 (пункт 4, два збійні бекенди, нижня межа 0.9 с для мовчазного), 3.1 (`pause backend` + `stop backend`), spec seo-page-head «Бекенд мовчить».

## Should fix

- [x] [tester] Smoke з `set -euo pipefail` і `curl | grep -q` падає на правильних сторінках (SIGPIPE, exit 23), особливо на sitemap прода - fix: тіло в змінну/файл, потім grep; `check` не обривається на `set -e`; `\r` з заголовків прибирається - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan Global Constraints, 3.1 Step 3
- [x] [tester] Canonical перевіряється суфіксом, тож хибний `nashi.site-base-url` пройде - fix: `SEO_SITE_BASE` (прод `https://nashi.now`, локально `http://localhost:4175`), точні `href`, `og:image`, перший `<loc>`; кількість `<loc>` = `totalItems + 2` - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan Verification, 3.1 (`SEO_SITE_BASE`)
- [x] [tester, programmer] Java і TS по-різному трактують пробіли (NBSP, `\n`), вектори цього не ловлять; емодзі-вектор не доходить до правила пари - fix: визначити «пробіл для розриву» = лише U+0020, «trim» і «непорожнє» = набір `[ \t\n\r\u00A0]`, трим до вимірювання; вектори: NBSP біля розрізу, `\n`, лише NBSP, довжини 159/160/161, `"a"×158 + "🎸" + "b"×10` → `"a"×158 + "…"`, пробіл на позиції 159 - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan Global Constraints, 1.2, 2.3; spec seo-page-head
- [x] [tester] Під час завантаження/помилки музиканта після навігації вкладка без заголовка - evidence: `MusicianPage.tsx:24-31` рендерить `<title>` лише з `data` - fix: plan 2.3 — `PageHead` з «Наші» під час pending/error; тест із затриманою MSW-відповіддю - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan 2.3; spec seo-page-head «Музикант ще вантажиться після переходу» (title `t('app.name')`)
- [x] [tester] CI не перевіряє, що збірка містить SSI-директиву, `robots.txt`, `og/*.jpg` і не містить `<title` - fix: ці перевірки в `web/scripts/check-bundle.mjs` (CI запускає його одразу після збірки) + тест у `check-bundle.test.mjs`; текстовий grep конфігу з 2.1 прибрати - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan 2.1 (`staticFileErrors`), 2.2 (`shellErrors`)
- [x] [tester] Зламана regex-location маршрутів дійде до проду без відкату: healthcheck бачить лише `/` - evidence: `infra/docker-compose.prod.yml:112` `wget … http://127.0.0.1/` - fix: healthcheck на `http://127.0.0.1/about` - decision: користувач обрав (а) — healthcheck на `/about`, 2026-12-20 - applied: plan Global Constraints, 3.2; design D10, Risks
- [x] [tester] 2.2 повнороутерний тест мокає `useMapController`, тож replace-навігації не відтворюються - fix: явні `router.navigate(…, {replace:true})` з `?discipline=MUSIC` і з тим самим location - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan 2.2
- [x] [tester, programmer] Verification пропускає кроки CI (`npm test -w contracts`, `bash infra/scripts/deploy.test.sh`) і e2e (`a11y.spec.ts` ловить сторінку без `<title>`) - fix: додати; e2e позначити як такий, що на цій машині не дає сигналу - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan Verification
- [x] [tester] Не перевірено, що `/internal/seo/head` ззовні недосяжний і що `/sitemap.xml` немає в springdoc - fix: smoke `/internal/seo/head` → 404 з оболонкою; IT — `/sitemap.xml` відсутній у `/v3/api-docs` - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan 1.5, 3.1; spec seo-page-head «Внутрішній шлях бекенда ззовні»
- [x] [programmer] `sitemap.xml` вийде як `text/plain` або 406: `ConditionalGet.respond` не ставить Content-Type (`api/ConditionalGet.java:20-25`) - fix: явний `Content-Type: application/xml;charset=UTF-8` без `produces`; IT з `Accept: text/html` → 200 XML - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan 1.5, design D3
- [x] [programmer] Повнороутерні тести не називають провайдерів - evidence: `MusicianPage.test.tsx:74-94`, `MapPage.test.tsx:57-66` - fix: обгортка `Providers` з `web/src/app/providers.tsx` + моки карти - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan 2.2, 2.3
- [x] [programmer] Після 0.1 дві живі копії `openspec/` - fix: після 0.1 оновлюється лише копія в worktree гілки, брифи задач посилаються на неї - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan Global Constraints
- [x] [programmer] `MSYS_NO_PATHCONV=1` + `$PWD` дає `/f/...` для docker.exe — не доведено - fix: `"$(pwd -W)/…"` - decision: прийнято (рекомендація «прийняти всі», 2026-12-20) - applied: plan Global Constraints, Verification, 0.1, 3.2

## Consider

- [tester] `//about`, `/m/../about`: nginx нормалізує `$uri`, а бекенд отримує сирий `$request_uri` — можна передавати очищений шлях; smoke `/m/%zz`, кирилиця, slug 201 символ.
- [tester] Smoke: діставати `og:image` зі сторінки й перевіряти 200 `image/*` для всіх трьох брендових картинок. (виправлено в plan 3.1)
- [tester] Smoke: 304 для sitemap через nginx (gzip робить ETag слабким).
- [tester] IT sitemap: ETag змінюється й при PUBLISHED → HIDDEN.
- [tester] Smoke на not-found: немає canonical, `og:url`, `ld+json`.
- [tester] `seo-smoke-seed.sh --remove`.
- [tester] Тести з `data-seo` у `document.head` чистять їх в `afterEach`. (виправлено в plan 2.2, 2.3)
- [tester] 2.3: `/suggest/` зі слешем у тесті «один `<title>`». (виправлено в plan 2.3)
- [tester] `seoCopy.test` зв'язує правки копірайту `about.intro` з CI web — попередити власника текстів. (записано в design Risks)
- [programmer] Seed: поле `origin.center`, не `point` (`artist/Origin.java:7-8`). (виправлено в plan 3.1)
- [programmer] Git Bash без `jq` — slug діставати `grep -o`. (виправлено в plan 3.1)
- [programmer] `trap 'docker rm -f …' EXIT` у `run.sh` і скриптах. (виправлено в plan 0.1, 3.1)
- [programmer] Бекенд чекає Mongo до 30 с (`nashi.mongo.server-selection-timeout`), nginx здається за 1 с — потоки Tomcat тримаються; лог WARN з обмеженням частоти.
- [programmer] Нормалізувати кінцевий слеш у `siteBaseUrl`.
- [both] Дві `meta description` на першому завантаженні для краулерів, що виконують JS (серверна й клієнтська, однаковий текст).

## Where the perspectives disagreed

- Ролі не розійшлися. Обидві незалежно підтвердили позицію аудитора A щодо React 19 (`createRoot` не перехоплює серверні теги; гілка перехоплення — лише при гідрації, `react-dom-client.development.js:14641-14764`).

## Not verified

- Уся поведінка nginx (read-timeout у SSI-підзапиті, `error_page =200` у підзапиті при головному 404, HEAD, 304 зі слабким ETag, 400 на `/m/%zz`) — прототип 0.1.
- Чи Docker Desktop мапить шлях bind-mount з Git Bash; чи `stop backend` лишає `web` живим.
- Порядок `<title>` у jsdom із серверним `<title data-seo>` і `router.subscribe` з lazy-маршрутами — тести 2.2/2.3.
- Прод-дані: NBSP біля позиції 160 в описах, усі slug під регулярку, реальні `NASHI_SITE_BASE_URL` і `NASHI_S3_PUBLIC_BASE_URL`.
- Чи встановлені на машині браузери Playwright потрібної версії і `jq`.
