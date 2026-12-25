import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adminTraces, analyze, fontPreloadErrors, shellErrors, staticFileErrors, testFilesIn } from './check-bundle.mjs'

const KB = 1024
const sizes = { 'a/index.js': 100 * KB, 'a/vendor.js': 50 * KB, 'a/maplibre-x.js': 300 * KB, 'a/MapPage.js': 10 * KB, 'a/Musician.js': 5 * KB }
const sizeOf = (f) => sizes[f] ?? 0
const base = () => ({
  'index.html': { file: 'a/index.js', imports: ['v'] },
  v: { file: 'a/vendor.js' },
  m: { file: 'a/maplibre-x.js', imports: ['v'] },
  'src/pages/MapPage.tsx': { file: 'a/MapPage.js', imports: ['index.html', 'm'] },
  'src/pages/MusicianPage.tsx': { file: 'a/Musician.js', imports: ['index.html'] },
})
const routes = { '/': 'src/pages/MapPage.tsx', '/m/:slug': 'src/pages/MusicianPage.tsx' }

test('a clean build passes and excludes maplibre from the sizes', () => {
  const r = analyze(base(), sizeOf, { routes })
  assert.deepEqual(r.errors, [])
  assert.equal(r.startKb, 150)
  assert.equal(r.perRoute['/'].kb, 160)
  assert.equal(r.perRoute['/'].withMap, true)
  assert.equal(r.perRoute['/m/:slug'].withMap, false)
})

test('a route over the first-load budget fails', () => {
  const s = { ...sizes, 'a/MapPage.js': 40 * KB }
  assert.match(analyze(base(), (f) => s[f] ?? 0, { routes }).errors[0], /route \/:/)
})

test('start JS over budget fails', () => {
  const s = { ...sizes, 'a/index.js': 140 * KB }
  assert.match(analyze(base(), (f) => s[f] ?? 0, { routes }).errors[0], /start JS/)
})

test('maplibre reachable from the start graph or another route fails', () => {
  const m = base()
  m['index.html'].imports.push('m')
  const errors = analyze(m, sizeOf, { routes }).errors.join('\n')
  assert.match(errors, /start graph/)
  assert.match(errors, /route \/m\/:slug: loads the maplibre chunk/)
})

test('a build without a maplibre chunk fails', () => {
  const m = base()
  delete m.m
  m['src/pages/MapPage.tsx'].imports = ['index.html']
  assert.match(analyze(m, sizeOf, { routes }).errors[0], /not split out/)
})

test('a production build must not ship the mock worker or the fixtures', () => {
  assert.deepEqual(testFilesIn(['assets', 'geo', 'index.html']), [])
  assert.deepEqual(testFilesIn(['assets', 'fixtures', 'geo', 'index.html', 'mockServiceWorker.js']), ['fixtures', 'mockServiceWorker.js'])
})

test('font preloads must name a built font that the CSS uses, with crossorigin', () => {
  const link = (href, extra = ' crossorigin') => `<link rel="preload" href="${href}" as="font" type="font/woff2"${extra} />`
  const css = '@font-face{src:url(/assets/a-1.woff2)}'
  const exists = (href) => href === '/assets/a-1.woff2' || href === '/assets/b-2.woff2'
  const html = (...tags) => `<head>${tags.join('')}<link rel="preload" href="/x.png" as="image"></head>`
  assert.deepEqual(fontPreloadErrors(html(link('/assets/a-1.woff2')), css, exists), [])
  assert.match(fontPreloadErrors(html(link('/src/ui/theme/fonts/a.woff2')), css, exists).join(), /not a built asset/)
  assert.match(fontPreloadErrors(html(link('/assets/c-3.woff2')), css, exists).join(), /missing from the build/)
  assert.match(fontPreloadErrors(html(link('/assets/b-2.woff2')), css, exists).join(), /no @font-face/)
  assert.match(fontPreloadErrors(html(link('/assets/a-1.woff2', '')), css, exists).join(), /crossorigin/)
})

test('a production build has no trace of the design admin (D-111)', () => {
  const clean = [{ name: 'assets/index-a.js', text: 'const routes=["/","/about"]' }, { name: 'index.html', text: '<div id="root">' }]
  assert.deepEqual(adminTraces(clean), [])
  const leaked = [
    { name: 'assets/index-a.js', text: 'localStorage.getItem("nashi.designOverrides")' },
    { name: 'assets/DesignAdminPage-b.js', text: 'className:"n-design-admin"' },
  ]
  const errors = adminTraces(leaked)
  assert.equal(errors.length, 2)
  assert.match(errors[0], /assets\/index-a\.js.*nashi\.designOverrides/)
  assert.match(errors[1], /DesignAdminPage/)
})

test('a child route loads its parent page too: the suggestion window over the map may load maplibre (D-122)', () => {
  const m = base()
  m['src/pages/SuggestPage.tsx'] = { file: 'a/Suggest.js', imports: ['index.html'] }
  const r = analyze(m, sizeOf, { routes: { ...routes, '/suggest': ['src/pages/MapPage.tsx', 'src/pages/SuggestPage.tsx'] }, mapRoutes: ['/', '/suggest'] })
  assert.deepEqual(r.errors, [])
  assert.equal(r.perRoute['/suggest'].withMap, true)
  // a page that is not a map route still may not
  const wrong = analyze(m, sizeOf, { routes: { ...routes, '/suggest': ['src/pages/MapPage.tsx', 'src/pages/SuggestPage.tsx'] }, mapRoutes: ['/'] })
  assert.match(wrong.errors.join('\n'), /route \/suggest: loads the maplibre chunk/)
})

test('the build must carry robots.txt and the three share previews', () => {
  assert.deepEqual(staticFileErrors(() => true), [])
  const noRobots = staticFileErrors((p) => p !== 'robots.txt')
  assert.equal(noRobots.length, 1)
  assert.match(noRobots[0], /robots\.txt/)
  const noAbout = staticFileErrors((p) => p !== 'og/og-about.jpg')
  assert.equal(noAbout.length, 1)
  assert.match(noAbout[0], /og\/og-about\.jpg/)
})

test('the built index.html keeps exactly one SSI directive for the server head tags and has no <title>', () => {
  const html = (head) => `<!doctype html><html><head><meta charset="UTF-8" />${head}</head><body><div id="root"></div></body></html>`
  const directive = '<!--# include virtual="/__seo/head" -->'
  assert.deepEqual(shellErrors(html(directive)), [])
  const none = shellErrors(html(''))
  assert.equal(none.length, 1)
  assert.match(none[0], /0 SSI directives/)
  const twice = shellErrors(html(directive + directive))
  assert.equal(twice.length, 1)
  assert.match(twice[0], /2 SSI directives/)
  const titled = shellErrors(html(directive + '<title>Наші</title>'))
  assert.equal(titled.length, 1)
  assert.match(titled[0], /<title>/)
  // the old shell: a title and no directive
  assert.equal(shellErrors(html('<title>Наші</title>')).length, 2)
})
