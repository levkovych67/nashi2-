import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render as renderDom, screen, within } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_COPY } from '../core/i18n/defaults.uk'
import AboutPage from './AboutPage'

afterEach(() => {
  cleanup()
  delete globalThis.__nashiMockProfileFlow
})

const render = (ui: ReactElement) =>
  renderDom(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)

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

  it('with the profile form on: «Запропонувати себе» and «Запропонувати митця», each past the choice (D-158)', async () => {
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    )
    const block = screen.getByTestId('about-suggest')
    const self = await within(block).findByRole('link', { name: DEFAULT_COPY['about.suggestSelf'] })
    expect(self.getAttribute('href')).toBe('/suggest?who=self')
    expect(within(block).getByRole('link', { name: 'Запропонувати митця' }).getAttribute('href')).toBe('/suggest?who=other')
    expect(block.textContent).toContain(DEFAULT_COPY['about.suggestProfile'])
  })

  it('with it off: the one button to the old form', async () => {
    globalThis.__nashiMockProfileFlow = false
    render(
      <MemoryRouter>
        <AboutPage />
      </MemoryRouter>,
    )
    const block = screen.getByTestId('about-suggest')
    // the config arrives: still one link, to /suggest
    await new Promise((r) => setTimeout(r, 50))
    expect(within(block).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/suggest'])
    expect(block.textContent).toContain(DEFAULT_COPY['about.suggest'])
  })
})
