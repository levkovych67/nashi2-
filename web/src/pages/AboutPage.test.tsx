import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_COPY } from '../core/i18n/defaults.uk'
import AboutPage from './AboutPage'

afterEach(cleanup)

describe('AboutPage', () => {
  it('credits the e-Ukraine font (Мінцифри, CC BY 4.0) with a link to its official page', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    )
    const link = screen.getByRole('link', { name: DEFAULT_COPY['about.source.font'] })
    expect(link.getAttribute('href')).toBe('https://thedigital.gov.ua/fonts')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.textContent).toMatch(/e-Ukraine.*Мінцифри.*CC BY 4\.0/)
  })
})
