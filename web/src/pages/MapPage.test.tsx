import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi, type Mock } from 'vitest'
import { DesignContext, loadDesignConfig, withDecisionOverrides } from '../core/design/config'
import type { DecisionsFile } from '../core/design/types'
import { DEFAULT_COPY } from '../core/i18n/defaults.uk'
import { DISCIPLINE_BARS } from '../core/map/disciplineBar'
import decisions from '../design/decisions.json'
import MapPage from './MapPage'

// The map page without the map: no WebGL in jsdom, and the controller is a still picture with recording handlers, so a
// test sees every action the page asks for (D-152, D-153).
vi.mock('../ui/map/MapView', () => ({ MapView: ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div> }))
// the profile form's flag (D-171) for the «i»'s «Запропонувати себе →»; no query client here
vi.mock('../api/queries', async (importOriginal) => ({ ...(await importOriginal<object>()), usePublicConfig: () => ({ data: undefined }) }))
vi.mock('../ui/map/MapOverlays', () => ({ MapOverlays: () => null }))
vi.mock('../ui/map/MapMarkers', () => ({ MapMarkers: () => null }))
vi.mock('../ui/map/PinDots', () => ({ DOTS_LAYER_ID: 'dots', PinDots: () => null }))

const handlers: Record<string, Mock> = {}
const recording = new Proxy(handlers, { get: (calls, name: string) => (calls[name] ??= vi.fn()) })
const controller: Record<string, unknown> & { selectedDisciplines: string[] } = {
  mapRef: { current: null },
  initialCamera: null,
  level: 'REGION',
  items: [],
  names: new Map(),
  placeName: new Map(),
  numeralRegions: false,
  dots: false,
  dotScale: null,
  dotPins: [],
  fillOpacity: {},
  blocked: false,
  toast: null,
  loading: false,
  loadError: null,
  activeFilterCount: 0,
  selectedRegions: [],
  regionOptions: undefined,
  disciplineOptions: undefined,
  selectedDisciplines: [],
  showBack: false,
  previewPin: undefined,
  preview: undefined,
  previewId: null,
  playingId: null,
  radio: { status: 'closed' },
  pinsLoaded: true,
  stack: null,
  handlers: recording,
}
vi.mock('../ui/map/useMapController', () => ({ useMapController: () => controller }))

afterEach(() => {
  cleanup()
  for (const name of Object.keys(handlers)) delete handlers[name]
})

function renderPage(override?: DecisionsFile['decisions']) {
  const design = loadDesignConfig(withDecisionOverrides(decisions as DecisionsFile, override))
  // the search beside ▶ has a query of its own (it asks nothing until something is typed)
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <DesignContext.Provider value={design}>
          <MapPage />
        </DesignContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('MapPage', () => {
  it('has no origin bar under the map: the «i» beside the sound shows the text (INFO_BUTTON approved, D-152)', () => {
    renderPage()
    expect(screen.queryByTestId('origin-notice')).toBeNull()
    expect(document.querySelector('.n-origin-notice, .n-legend-bar')).toBeNull()
    const sound = screen.getByTestId('radio-play').parentElement!
    const info = within(sound).getByRole('button', { name: DEFAULT_COPY['map.originInfo'] })
    fireEvent.click(info)
    expect(within(sound).getByTestId('origin-hint-notice').textContent).toBe(DEFAULT_COPY['map.originNotice'])
    // the types on now, from the map's selection (D-157)
    expect(within(sound).getByTestId('origin-hint-selection').textContent).toBe('Показано всіх митців')
    fireEvent.pointerDown(screen.getByTestId('map'))
    expect(screen.queryByTestId('origin-hint')).toBeNull()
  })

  it('the search is the first of the round buttons at the top right, left of ▶ and the «i» (D-175)', () => {
    renderPage()
    const sound = screen.getByTestId('radio-play').parentElement!
    const order = [...sound.children].map((el) => (el as HTMLElement).dataset.testid)
    expect(order).toEqual(['map-search', 'radio-play', 'origin-info'])
    const search = within(sound).getByRole('button', { name: DEFAULT_COPY['search.open'] })
    fireEvent.click(search)
    expect(within(sound).getByRole('combobox', { name: DEFAULT_COPY['search.label'] })).toBeTruthy()
    // a press on the map closes it, as it closes the «i»'s hint
    fireEvent.pointerDown(screen.getByTestId('map'))
    expect(within(sound).queryByRole('combobox')).toBeNull()
  })

  it('has no sound on/off button beside ▶ (owner, 2026-12-07)', () => {
    renderPage()
    expect(screen.queryByTestId('sound-toggle')).toBeNull()
    expect(screen.queryByRole('button', { name: /звук/i })).toBeNull()
    expect(screen.getByTestId('radio-play')).toBeTruthy()
  })

  it('another map.origin-notice (the design admin) brings the bar back and has no «i»', () => {
    renderPage({ 'map.origin-notice': { variant: 'LEGEND_BAR', status: 'APPROVED' } })
    expect(screen.getByTestId('origin-notice').textContent).toBe(DEFAULT_COPY['map.originNotice'])
    expect(screen.queryByTestId('origin-info')).toBeNull()
  })

  it('shows the 8 artist types at the bottom, ICON_ROW as approved (D-153)', () => {
    renderPage()
    const bar = screen.getByTestId('discipline-bar')
    expect(bar.getAttribute('data-variant')).toBe('ICON_ROW')
    expect(within(bar).getAllByRole('button')).toHaveLength(8)
  })

  it('in every variant the buttons show the map\'s discipline filter and a tap toggles it there, nothing else', () => {
    for (const variant of DISCIPLINE_BARS) {
      controller.selectedDisciplines = ['LITERATURE', 'PAINTING']
      renderPage({ 'map.discipline-bar': { variant, status: 'APPROVED' } })
      const bar = screen.getByTestId('discipline-bar')
      expect(bar.getAttribute('data-variant')).toBe(variant)
      const buttons = within(bar).getAllByRole('button')
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
        'Музика', 'Живопис і графіка', 'Скульптура', 'Архітектура й дизайн', 'Акторство', 'Режисура', 'Література', 'Цифрові медіа',
      ])
      // chosen in the filter sheet (or by an earlier tap): lit here
      expect(buttons.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.discipline)).toEqual(['PAINTING', 'LITERATURE'])
      fireEvent.click(within(bar).getByRole('button', { name: 'Музика' }))
      fireEvent.click(within(bar).getByRole('button', { name: 'Література' }))
      expect(handlers.toggleDiscipline.mock.calls).toEqual([['MUSIC'], ['LITERATURE']])
      // the camera, the regions and the rest are not asked for anything
      const asked = Object.entries(handlers).filter(([, fn]) => fn.mock.calls.length > 0).map(([name]) => name)
      expect(asked).toEqual(['toggleDiscipline'])
      cleanup()
      for (const name of Object.keys(handlers)) delete handlers[name]
    }
    controller.selectedDisciplines = []
  })
})
