import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// Source files that vite.config.ts copies into dist; checked here without a build (dist/ is checked by check-bundle.mjs).
const statik = join(dirname(fileURLToPath(import.meta.url)), '../static')

test('robots.txt allows crawling and points to the sitemap', () => {
  // core.autocrlf may check the file out with CRLF on Windows: compare the lines, not the line-ending bytes
  const text = readFileSync(join(statik, 'robots.txt'), 'utf8').replace(/\r\n/g, '\n')
  assert.equal(text, 'User-agent: *\nAllow: /\n\nSitemap: https://nashi.now/sitemap.xml\n')
})

test('the share previews exist', () => {
  for (const name of ['og-default.jpg', 'og-about.jpg', 'og-suggest.jpg']) {
    assert.ok(existsSync(join(statik, 'og', name)), `static/og/${name} is missing`)
  }
})
