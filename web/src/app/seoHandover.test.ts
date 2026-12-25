import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { createElement, Suspense, type ReactNode } from 'react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Providers } from './providers'
import { appRoutes } from './router'
import { installSeoHandover } from './seoHandover'

// The map page without the map, as in MapPage.test.tsx: no WebGL in jsdom, and the controller is a still picture.
vi.mock('../ui/map/MapView', () => ({ MapView: ({ children }: { children: ReactNode }) => createElement('div', { 'data-testid': 'map' }, children) }))
vi.mock('../api/queries', async (importOriginal) => ({ ...(await importOriginal<object>()), usePublicConfig: () => ({ data: undefined }) }))
vi.mock('../ui/map/MapOverlays', () => ({ MapOverlays: () => null }))
vi.mock('../ui/map/MapMarkers', () => ({ MapMarkers: () => null }))
vi.mock('../ui/map/PinDots', () => ({ DOTS_LAYER_ID: 'dots', PinDots: () => null }))
vi.mock('../ui/map/useMapController', () => ({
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

type FakeState = { location: { pathname: string } }

function fakeRouter(pathname: string) {
  const listeners = new Set<(state: FakeState) => void>()
  return {
    state: { location: { pathname } },
    subscribe(fn: (state: FakeState) => void) {
      listeners.add(fn)
      return () => void listeners.delete(fn)
    },
    emit(next: string) {
      this.state = { location: { pathname: next } }
      for (const fn of [...listeners]) fn(this.state)
    },
    listenerCount: () => listeners.size,
  }
}

function seoTag(name: string) {
  const el = document.createElement('meta')
  el.setAttribute('name', name)
  el.setAttribute('data-seo', '')
  document.head.append(el)
  return el
}

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  document.head.querySelectorAll('[data-seo]').forEach((el) => el.remove())
})

describe('installSeoHandover', () => {
  it('keeps the server tags while the pathname stays, and drops them on the first move to another route', () => {
    const router = fakeRouter('/')
    const kept = document.createElement('meta')
    kept.setAttribute('name', 'viewport-like')
    document.head.append(kept)
    seoTag('description')
    seoTag('robots')
    installSeoHandover(router)

    router.emit('/') // MapPage's replace-navigation with a new key, ?discipline=MUSIC
    router.emit('/')
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(2)

    router.emit('/about')
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(0)
    expect(document.head.contains(kept)).toBe(true)
    kept.remove()

    router.emit('/suggest') // a second move breaks nothing
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(0)
  })

  it('treats a trailing slash as the same route', () => {
    const router = fakeRouter('/about')
    seoTag('description')
    installSeoHandover(router)
    router.emit('/about/')
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(1)
    router.emit('/')
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(0)
  })

  it('unsubscribes after the handover, and the returned function unsubscribes early', () => {
    const router = fakeRouter('/')
    installSeoHandover(router)
    expect(router.listenerCount()).toBe(1)
    router.emit('/about')
    expect(router.listenerCount()).toBe(0)

    const other = fakeRouter('/')
    seoTag('description')
    installSeoHandover(other)()
    other.emit('/about')
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(1)
  })

  it('works on the document it is given', () => {
    const doc = document.implementation.createHTMLDocument('x')
    const el = doc.createElement('meta')
    el.setAttribute('data-seo', '')
    doc.head.append(el)
    seoTag('description')
    const router = fakeRouter('/')
    installSeoHandover(router, doc)
    router.emit('/about')
    expect(doc.head.querySelectorAll('[data-seo]')).toHaveLength(0)
    expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(1)
  })
})

// the first render waits for the lazy page chunks to be transformed
const SLOW = { timeout: 15000 }

describe('installSeoHandover on the real router', () => {
  async function renderApp(entry: string) {
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {}) // jsdom has no media; the page's player stops on unmount
    seoTag('description')
    seoTag('robots')
    const router = createMemoryRouter(appRoutes, { initialEntries: [entry] })
    installSeoHandover(router)
    render(
      createElement(Providers, null, createElement(Suspense, { fallback: null }, createElement(RouterProvider, { router }))),
    )
    return router
  }

  it.each([['/', () => screen.findByTestId('map', {}, SLOW)], ['/m/okean-elzy', () => screen.findByRole('heading', { level: 1 }, SLOW)]])(
    'on %s the server tags survive the first render, the data load and replace-navigations of the same route',
    async (entry, ready) => {
      const router = await renderApp(entry)
      await ready()
      await waitFor(() => expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(2))

      await router.navigate(`${entry}?discipline=MUSIC`, { replace: true })
      await router.navigate(router.state.location, { replace: true })
      expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(2)

      await router.navigate('/about')
      expect(document.head.querySelectorAll('[data-seo]')).toHaveLength(0)
    },
    30000,
  )
})
