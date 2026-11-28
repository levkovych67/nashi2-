import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { components } from '../../api/types.gen'
import { createCopy } from '../../core/i18n/copy'
import { BiographySection } from './BiographySection'

const t = createCopy({})
const BIO: components['schemas']['Biography'] = {
  paragraphs: ['Перший абзац.', 'Другий абзац.'],
  sources: [{ title: 'Джерело', url: 'https://example.com/a' }],
  license: 'CC BY-SA 4.0',
  aiModel: 'claude-opus-5-5',
  updatedAt: '2026-11-28T10:00:00Z',
}

afterEach(cleanup)

describe('BiographySection', () => {
  it('shows paragraphs, the AI note, sources and the licence', () => {
    render(<BiographySection biography={BIO} />)
    expect(screen.getByText('Перший абзац.')).toBeTruthy()
    expect(screen.getByText(t('musician.biography.aiNote'))).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Джерело' }).getAttribute('href')).toBe('https://example.com/a')
    expect(screen.getByText(t('musician.biography.license', { license: 'CC BY-SA 4.0' }))).toBeTruthy()
  })

  it('has no AI note without aiModel', () => {
    render(<BiographySection biography={{ ...BIO, aiModel: null }} />)
    expect(screen.queryByText(t('musician.biography.aiNote'))).toBeNull()
  })

  it('has no licence line without license', () => {
    render(<BiographySection biography={{ ...BIO, license: null }} />)
    expect(screen.queryByText(/Текст доступний за ліцензією/)).toBeNull()
  })

  it('has no sources list without sources', () => {
    render(<BiographySection biography={{ ...BIO, sources: [] }} />)
    expect(screen.queryByRole('list')).toBeNull()
  })
})
