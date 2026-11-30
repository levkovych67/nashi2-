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

  it('«Основа карти» links the OpenStreetMap licence (ODbL) and OpenMapTiles: the map credits fade out (D-102)', () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    )
    const osm = screen.getByRole('link', { name: DEFAULT_COPY['about.source.osm'] })
    expect(osm.getAttribute('href')).toBe('https://www.openstreetmap.org/copyright')
    expect(osm.textContent).toMatch(/OpenStreetMap.*ODbL/)
    const omt = screen.getByRole('link', { name: DEFAULT_COPY['about.source.omt'] })
    expect(omt.getAttribute('href')).toBe('https://openmaptiles.org/')
    expect(screen.getByTestId('about-map-source').textContent).toBe(
      'Основа карти: © учасники OpenStreetMap (ліцензія ODbL), © OpenMapTiles, тайли OpenFreeMap.',
    )
  })
})
