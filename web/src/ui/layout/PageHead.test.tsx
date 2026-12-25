import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { createElement, Suspense, type ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Providers } from '../../app/providers'
import { appRoutes } from '../../app/router'
import { installSeoHandover } from '../../app/seoHandover'
import { PageHead } from './PageHead'

// The map page without the map, as in MapPage.test.tsx: no WebGL in jsdom, and the controller is a still picture.
vi.mock('../map/MapView', () => ({ MapView: ({ children }: { children: ReactNode }) => createElement('div', { 'data-testid': 'map' }, children) }))
vi.mock('../../api/queries', async (importOriginal) => ({ ...(await importOriginal<object>()), usePublicConfig: () => ({ data: undefined }) }))
vi.mock('../map/MapOverlays', () => ({ MapOverlays: () => null }))
vi.mock('../map/MapMarkers', () => ({ MapMarkers: () => null }))
vi.mock('../map/PinDots', () => ({ DOTS_LAYER_ID: 'dots', PinDots: () => null }))
vi.mock('../map/useMapController', () => ({
  useMapController: () => ({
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
    handlers: new Proxy({}, { get: () => () => {} }),
  }),
}))


const ABOUT_DESCRIPTION =
  'Інтерактивна карта українських митців за місцем походження: музиканти й гурти, художники, скульптори, архітектори й дизайнери, актори, режисери, письменники й…'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.head.querySelectorAll('[data-seo]').forEach((el) => el.remove())
})

const meta = (name: string) => document.head.querySelector(`meta[name="${name}"]`)?.getAttribute('content') ?? null

describe('PageHead', () => {
  it('sets the title and the description', () => {
    render(createElement(PageHead, { title: 'Заголовок', description: 'Опис' }))
    expect(document.title).toBe('Заголовок')
    expect(meta('description')).toBe('Опис')
    expect(meta('robots')).toBeNull()
  })

  it('writes noindex as the robots meta', () => {
    render(createElement(PageHead, { title: 'Заголовок', noindex: true }))
    expect(meta('robots')).toBe('noindex')
  })

  it('has no description meta without a description', () => {
    render(createElement(PageHead, { title: 'Заголовок', description: null }))
    expect(meta('description')).toBeNull()
  })
})

// the first render waits for the lazy page chunks to be transformed
const SLOW = { timeout: 15000 }

describe('the head of every route', () => {
  async function renderApp(entry: string) {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}) // jsdom has no media; the page's player stops on unmount
    const router = createMemoryRouter(appRoutes, { initialEntries: [entry] })
    installSeoHandover(router)
    render(createElement(Providers, null, createElement(Suspense, { fallback: null }, createElement(RouterProvider, { router }))))
    return router
  }

  it('/ is the map: the home title and description', async () => {
    await renderApp('/')
    await screen.findByTestId('map', {}, SLOW)
    await waitFor(() => expect(document.title).toBe('Наші — карта українських митців'))
    expect(meta('description')).toBe('Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші.')
    expect(meta('robots')).toBeNull()
  }, 30000)

  it('/about has its title and the intro cut to 160 characters', async () => {
    await renderApp('/about')
    await screen.findByTestId('about-page', {}, SLOW)
    await waitFor(() => expect(document.title).toBe('Про проєкт — Наші'))
    expect(meta('description')).toBe(ABOUT_DESCRIPTION)
    expect(meta('robots')).toBeNull()
  }, 30000)

  it.each(['/suggest', '/suggest/'])('%s has exactly one title, and noindex', async (entry) => {
    await renderApp(entry)
    await screen.findByTestId('map', {}, SLOW)
    await waitFor(() => expect(document.title).toBe('Запропонувати митця — Наші'))
    expect([...document.head.querySelectorAll('title')].map((el) => el.textContent)).toEqual(['Запропонувати митця — Наші'])
    expect(meta('description')).toBe('Додайте митця до карти України.')
    expect(meta('robots')).toBe('noindex')
  }, 30000)

  it('an unknown address is «not found», noindex, with the home description', async () => {
    await renderApp('/no/such/page')
    await waitFor(() => expect(document.title).toBe('Сторінку не знайдено — Наші'), SLOW)
    expect(meta('description')).toBe('Інтерактивна карта українських митців за місцем походження: музиканти, художники, актори, письменники та інші.')
    expect(meta('robots')).toBe('noindex')
  }, 30000)

  it('an unknown musician is «not found» too', async () => {
    await renderApp('/m/no-such-musician')
    await waitFor(() => expect(document.title).toBe('Сторінку не знайдено — Наші'), SLOW)
    expect(meta('robots')).toBe('noindex')
  }, 30000)

  it('going from the map to a musician replaces the server title and drops the server tags', async () => {
    const serverTitle = document.createElement('title')
    serverTitle.setAttribute('data-seo', '')
    serverTitle.textContent = 'Наші — карта українських митців'
    const serverDescription = document.createElement('meta')
    serverDescription.setAttribute('name', 'description')
    serverDescription.setAttribute('data-seo', '')
    serverDescription.setAttribute('content', 'server')
    document.head.append(serverTitle, serverDescription)
    const router = await renderApp('/')
    await screen.findByTestId('map', {}, SLOW)

    await router.navigate('/m/okean-elzy')
    await screen.findByRole('heading', { level: 1 }, SLOW)
    await waitFor(() => expect(document.title).toBe('Океан Ельзи — Наші'))
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(0)
    expect(document.head.querySelectorAll('title')).toHaveLength(1)
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1)
  }, 30000)
})
