// Performance budgets read from the built dist (run `npm run build -w web` first):
//  - start JS (the static import graph of index.html, which every route loads) <= 180 KB gzip, with no maplibre in it;
//  - the `maplibre` chunk (maplibre-gl + react-map-gl) is reachable from the map routes only: `/` and `/suggest` (the
//    suggestion window over the map, D-122), never from `/m/:slug`, `/about` or the not-found page;
//  - first-load JS of every route (start + its page chunk and what that imports) without maplibre stays under
//    START_BUDGET_KB too, `/` included (the Ukraine geometry is fetched from /geo at runtime, not bundled);
//  - no test files (the MSW worker, fixture audio and images) in the production build;
//  - every font preload of index.html names a built file that the CSS uses (else it is a 404 or a second download);
//  - the static files nginx serves as they are (robots.txt and the three share previews) are in the build;
//  - the built index.html keeps the one SSI directive where nginx puts the page's head tags, and no <title> of its own;
//  - no trace of the design admin (its page, route and overrides, D-111) unless the build was made with VITE_DESIGN_ADMIN=1.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

export const START_BUDGET_KB = 180
export const MAP_CHUNK = 'maplibre'

/** Route → the page chunks it loads (a child route loads its parent's too). */
export const ROUTES = {
  '/': 'src/pages/MapPage.tsx',
  '/m/:slug': 'src/pages/MusicianPage.tsx',
  '/suggest': ['src/pages/MapPage.tsx', 'src/pages/SuggestPage.tsx'],
  '/about': 'src/pages/AboutPage.tsx',
  '*': 'src/pages/NotFoundPage.tsx',
}

/** The routes that show the map, so load maplibre. */
export const MAP_ROUTES = ['/', '/suggest']

/** Static import closure of a manifest entry (entry included). */
export function closure(manifest, entry) {
  const seen = new Set()
  const visit = (key) => {
    if (seen.has(key)) return
    seen.add(key)
    for (const dep of manifest[key]?.imports ?? []) visit(dep)
  }
  visit(entry)
  return [...seen]
}

const isMap = (manifest, key) => manifest[key].file.endsWith('.js') && manifest[key].file.split('/').pop().startsWith(`${MAP_CHUNK}-`)

/** `sizeOf(file)` returns gzip bytes. Returns the measurements and the list of broken budgets. */
export function analyze(manifest, sizeOf, { entry = 'index.html', routes = ROUTES, mapRoutes = MAP_ROUTES } = {}) {
  const errors = []
  const kb = (keys) => keys.reduce((sum, k) => sum + sizeOf(manifest[k].file), 0) / 1024
  const jsOnly = (keys) => keys.filter((k) => manifest[k].file.endsWith('.js'))

  const mapKey = Object.keys(manifest).find((k) => isMap(manifest, k))
  if (!mapKey) errors.push(`no "${MAP_CHUNK}" chunk in the build: maplibre is not split out`)

  const start = jsOnly(closure(manifest, entry))
  const startKb = kb(start)
  if (startKb > START_BUDGET_KB) errors.push(`start JS is ${startKb.toFixed(1)} KB gzip, budget ${START_BUDGET_KB} KB`)
  if (mapKey && start.includes(mapKey)) errors.push('the start graph (index.html) loads the maplibre chunk')

  const perRoute = {}
  for (const [route, pageOrPages] of Object.entries(routes)) {
    const pages = [pageOrPages].flat()
    const missing = pages.filter((page) => !manifest[page])
    if (missing.length) {
      errors.push(`route ${route}: ${missing.join(', ')} is not in the manifest`)
      continue
    }
    const all = jsOnly([...new Set([...closure(manifest, entry), ...pages.flatMap((page) => closure(manifest, page))])])
    const withMap = mapKey ? all.includes(mapKey) : false
    const withoutMap = all.filter((k) => k !== mapKey)
    perRoute[route] = { kb: kb(withoutMap), mapKb: withMap ? kb([mapKey]) : 0, withMap }
    const map = mapRoutes.includes(route)
    if (map && mapKey && !withMap) errors.push(`route ${route}: the map route does not load the maplibre chunk`)
    if (!map && withMap) errors.push(`route ${route}: loads the maplibre chunk, only the map routes may`)
    if (perRoute[route].kb > START_BUDGET_KB) errors.push(`route ${route}: ${perRoute[route].kb.toFixed(1)} KB gzip without maplibre, budget ${START_BUDGET_KB} KB`)
  }
  return { startKb, mapKb: mapKey ? kb([mapKey]) : 0, perRoute, errors }
}

/**
 * Strings only the design admin has (D-111): the key of its overrides in localStorage and the page's class. A production
 * build drops the page, its route and the override code; one of these in dist means it did not.
 */
export const ADMIN_MARKERS = ['nashi.designOverrides', 'n-design-admin']

/** `files`: [{ name, text }] of the build. One error per file that holds a marker. */
export function adminTraces(files) {
  const errors = []
  for (const { name, text } of files) {
    const found = ADMIN_MARKERS.filter((m) => text.includes(m))
    if (found.length) errors.push(`${name}: the design admin is in the build (${found.join(', ')})`)
  }
  return errors
}

/** Test-only files of the mock build (vite.config.ts copies them only with VITE_API_MOCK=1 or the dev server). */
export const TEST_FILES = ['fixtures', 'mockServiceWorker.js']

/** The test-only entries among the top-level entries of a dist directory. */
export const testFilesIn = (entries) => entries.filter((e) => TEST_FILES.includes(e))

/** Font preloads of the built index.html: a built asset, present, used by the CSS, fetched in CORS mode like fonts are. */
export function fontPreloadErrors(html, css, exists) {
  const errors = []
  for (const [tag] of html.matchAll(/<link\b[^>]*\brel="preload"[^>]*>/g)) {
    if (!/\bas="font"/.test(tag)) continue
    const href = /\bhref="([^"]+)"/.exec(tag)?.[1]
    if (!href?.startsWith('/assets/')) errors.push(`font preload ${href ?? tag}: not a built asset`)
    else if (!exists(href)) errors.push(`font preload ${href}: missing from the build`)
    else if (!css.includes(href)) errors.push(`font preload ${href}: no @font-face in the CSS uses it`)
    if (!/\scrossorigin\b/.test(tag)) errors.push(`font preload ${href ?? tag}: needs crossorigin, or the font is fetched twice`)
  }
  return errors
}

/** Files of the build that crawlers and share previews fetch at fixed addresses (copied by vite.config.ts). */
export const STATIC_FILES = ['robots.txt', 'og/og-default.jpg', 'og/og-about.jpg', 'og/og-suggest.jpg']

/** `exists(path)` takes a path relative to dist. One error per missing file of STATIC_FILES. */
export const staticFileErrors = (exists) => STATIC_FILES.filter((p) => !exists(p)).map((p) => `${p}: missing from the build`)

/** Where nginx puts the page's head tags (`ssi on`): an HTML comment starting with `#`. */
export const SEO_HEAD_DIRECTIVE = /<!--#\s*include\s+virtual="\/__seo\/head"\s*-->/g

/** The built index.html: exactly one SSI directive, and no <title>, which the server tags or the pages bring. */
export function shellErrors(html) {
  const errors = []
  const directives = html.match(SEO_HEAD_DIRECTIVE)?.length ?? 0
  if (directives !== 1) errors.push(`index.html: ${directives} SSI directives include virtual="/__seo/head", need exactly 1`)
  if (/<title/i.test(html)) errors.push('index.html: has a <title>; the head tags come from the server and the pages')
  return errors
}

function main() {
  const dist = resolve(dirname(fileURLToPath(import.meta.url)), '../dist')
  const manifest = JSON.parse(readFileSync(join(dist, '.vite/manifest.json'), 'utf8'))
  const sizeOf = (file) => gzipSync(readFileSync(join(dist, file)), { level: 9 }).length
  const { startKb, mapKb, perRoute, errors } = analyze(manifest, sizeOf)
  const stray = testFilesIn(readdirSync(dist))
  if (stray.length) errors.push(`test files in the production build: ${stray.join(', ')}`)
  const assets = join(dist, 'assets')
  const css = readdirSync(assets).filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(assets, f), 'utf8')).join('\n')
  errors.push(...staticFileErrors((p) => existsSync(join(dist, p))))
  const shell = readFileSync(join(dist, 'index.html'), 'utf8')
  errors.push(...shellErrors(shell))
  errors.push(...fontPreloadErrors(shell, css, (href) => existsSync(join(dist, href))))
  // a demo build may carry the design admin on purpose (VITE_DESIGN_ADMIN=1); a production build never
  if (process.env.VITE_DESIGN_ADMIN !== '1') {
    const files = [
      'index.html',
      ...readdirSync(assets).filter((f) => /\.(js|css)$/.test(f)).map((f) => `assets/${f}`),
    ].map((name) => ({ name, text: readFileSync(join(dist, name), 'utf8') }))
    errors.push(...adminTraces(files))
    if (Object.keys(manifest).some((k) => k.includes('DesignAdmin'))) errors.push('the design admin page is in the build manifest')
  }
  console.log(`start JS: ${startKb.toFixed(1)} KB gzip (budget ${START_BUDGET_KB})`)
  console.log(`maplibre chunk: ${mapKb.toFixed(1)} KB gzip`)
  for (const [route, r] of Object.entries(perRoute)) {
    console.log(`  ${route.padEnd(10)} ${r.kb.toFixed(1).padStart(6)} KB without maplibre${r.withMap ? ` + maplibre ${r.mapKb.toFixed(1)} KB` : ''}`)
  }
  if (errors.length) {
    for (const e of errors) console.error(`FAIL ${e}`)
    process.exit(1)
  }
  console.log('bundle budgets OK')
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
