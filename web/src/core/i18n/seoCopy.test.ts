import { describe, expect, it } from 'vitest'
import pages from '../../../../contracts/seo/pages.uk.json'
import copyOverrides from '../../design/copy.uk.json'
import { createCopy } from './copy'

// The server renders the head of the first page from contracts/seo/pages.uk.json; the client shows what its copy says.
// Both must agree, or the title would flip right after the page loads.
const t = createCopy(copyOverrides)

describe('seo copy', () => {
  it.each([
    ['seo.home.title', pages.pages.home.title],
    ['seo.home.description', pages.pages.home.description],
    ['seo.about.title', pages.pages.about.title],
    ['about.intro', pages.pages.about.description],
    ['seo.suggest.title', pages.pages.suggest.title],
    ['seo.suggest.description', pages.pages.suggest.description],
    ['seo.notFound.title', pages.pages.notFound.title],
  ] as const)('%s is what the server sends', (key, expected) => {
    expect(t(key)).toBe(expected)
  })

  it('the musician title is the name and the brand', () => {
    expect(`Океан Ельзи — ${t('app.name')}`).toBe('Океан Ельзи — Наші')
  })
})
