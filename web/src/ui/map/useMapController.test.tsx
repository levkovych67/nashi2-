import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { server } from '../../api/mocks/node'
import { RECENT_MUSICIANS } from '../../api/queries'
import type { components } from '../../api/types.gen'
import { DesignContext, loadDesignConfig } from '../../core/design/config'
import type { DesignConfig } from '../../core/design/types'
import mapDots from '../../../../contracts/fixtures/map-dots.json'
import mapDetails from '../../../../contracts/fixtures/map-details.json'
import { decodeDots, joinDetails } from '../../core/map/mapData'
import { mapPart } from '../../api/mocks/mapParts'
import { useMapController } from './useMapController'

type MapPin = components['schemas']['MapPin']

const player = vi.hoisted(() => ({
  state: { status: 'idle', musicianId: null as string | null, clipId: null as string | null },
  previewId: null as string | null,
  noAudio: new Set<string>(),
  pointerEnter: vi.fn(),
  pointerLeave: vi.fn(),
  gesture: vi.fn(),
  playMusician: vi.fn(),
  stop: vi.fn(),
}))
vi.mock('../../core/audio/useFragmentPlayer', () => ({ useFragmentPlayer: () => ({ ...player }) }))

/** A part MSW serves as /map/dots and /map/details (D-147, D-154), named, in its order. */
const part = (query: string) => {
  const { dots, details } = mapPart(mapDots as components['schemas']['MapDots'], mapDetails, new URLSearchParams(query))
  return joinDetails(decodeDots(dots), details, dots.version)!
}
/** Every pin as the map has them: the musicians first, then every other artist (D-154). */
const FIXTURE_PINS = [...part('discipline=MUSIC'), ...part('withoutDiscipline=MUSIC')]
const MUSICIANS = FIXTURE_PINS.filter((p) => p.disciplines.includes('MUSIC')).length
const LVIV_COUNT = FIXTURE_PINS.filter((p) => p.region === 'LVIV').length
/** The named pin of a dot. */
const pinAt = (dot: { index: number }) => FIXTURE_PINS[dot.index]

// A pin from contracts/fixtures/map-pins.json, served by MSW.
const round4 = (degrees: number) => Math.round(degrees * 1e4) / 1e4

const okeanElzy: MapPin = {
  id: '945a9193544ad1ca7a278141', slug: 'okean-elzy', name: 'Океан Ельзи', kind: 'BAND', hasAudio: true, hasTrack: false,
  lat: 49.828536358078686, lon: 24.021302050093865, region: 'LVIV', placeId: 'Q36036', disciplines: ['MUSIC'],
}

let search = ''
function Probe() {
  search = useLocation().search
  return null
}

/**
 * The controller at `url`; by default `?discipline=` (no type chosen: everyone), so a test sees every artist. A plain
 * '/' is a first visit, which opens on the musicians (D-154).
 */
function setup(design: DesignConfig = loadDesignConfig(null), url = '/?discipline=') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <DesignContext.Provider value={design}>
        <MemoryRouter initialEntries={[url]}>
          <Probe />
          {children}
        </MemoryRouter>
      </DesignContext.Provider>
    </QueryClientProvider>
  )
  return renderHook(() => useMapController(), { wrapper })
}

afterEach(() => {
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

beforeEach(() => {
  vi.clearAllMocks()
  player.state = { status: 'idle', musicianId: null, clipId: null }
  player.previewId = null
})

describe('useMapController', () => {
  it('a mouse click opens the preview without the audio gesture', async () => {
    const { result } = setup()
    act(() => result.current.handlers.onPin(okeanElzy, 'mouse'))
    await waitFor(() => expect(result.current.previewPin?.slug).toBe('okean-elzy'))
    expect(player.gesture).not.toHaveBeenCalled()
  })

  it('a tap (touch, pen, keyboard) goes to the audio core', () => {
    const { result } = setup()
    act(() => result.current.handlers.onPin(okeanElzy, 'tap'))
    expect(player.gesture).toHaveBeenCalledWith({ type: 'tap', musicianId: okeanElzy.id })
  })

  it('mouse hover is forwarded to the audio core', () => {
    const { result } = setup()
    result.current.handlers.onHoverStart('x')
    result.current.handlers.onHoverEnd('x')
    expect(player.pointerEnter).toHaveBeenCalledWith('x')
    expect(player.pointerLeave).toHaveBeenCalledWith('x')
  })

  it('handlers stay the same object when audio or preview state changes, and use the latest state', async () => {
    const { result, rerender } = setup()
    const before = result.current.handlers
    player.state = { status: 'playing', musicianId: okeanElzy.id, clipId: 'c1' }
    player.previewId = okeanElzy.id
    rerender()
    expect(result.current.handlers).toBe(before)
    expect(result.current.playingId).toBe(okeanElzy.id)
    act(() => result.current.handlers.closeSheets())
    expect(player.gesture).toHaveBeenCalledWith({ type: 'closePreview', musicianId: okeanElzy.id })
  })

  describe('sound', () => {
    it('muted: hover and tap do not start audio, a tap only opens the preview', async () => {
      const { result } = setup()
      act(() => result.current.handlers.toggleSound())
      expect(result.current.muted).toBe(true)
      expect(player.stop).toHaveBeenCalled()
      result.current.handlers.onHoverStart('x')
      expect(player.pointerEnter).not.toHaveBeenCalled()
      act(() => result.current.handlers.onPin(okeanElzy, 'tap'))
      expect(player.gesture).not.toHaveBeenCalled()
      await waitFor(() => expect(result.current.previewPin?.slug).toBe('okean-elzy'))
    })

    it('unmuting lets hover through again', () => {
      const { result } = setup()
      act(() => result.current.handlers.toggleSound())
      act(() => result.current.handlers.toggleSound())
      expect(result.current.muted).toBe(false)
      result.current.handlers.onHoverStart('x')
      expect(player.pointerEnter).toHaveBeenCalledWith('x')
    })

    it('while the browser blocks sound, the press clears the blocked state instead of muting', () => {
      player.state = { status: 'blocked', musicianId: okeanElzy.id, clipId: 'c1' }
      const { result } = setup()
      expect(result.current.blocked).toBe(true)
      act(() => result.current.handlers.toggleSound())
      expect(player.stop).toHaveBeenCalled()
      expect(result.current.muted).toBe(false)
    })
  })

  describe('loading and errors', () => {
    it('says it is loading until the map has something to show', async () => {
      const { result } = setup()
      expect(result.current.loading).toBe(true)
      expect(result.current.loadError).toBeNull()
      await waitFor(() => expect(result.current.loading).toBe(false))
    })

    it('a failed load shows its message instead of an empty map, and retry loads it again', async () => {
      let fail = true
      server.use(http.get('*/map/regions', () => (fail ? HttpResponse.error() : undefined)))
      const { result } = setup()
      await waitFor(() => expect(result.current.loadError).toBe('errors.network'))
      expect(result.current.loading).toBe(false)
      fail = false
      act(() => result.current.handlers.retryLoad())
      await waitFor(() => expect(result.current.loadError).toBeNull())
      await waitFor(() => expect(result.current.regionOptions).toBeDefined())
    })

    it('a server error says the generic message', async () => {
      server.use(http.get('*/map/dots', () => new HttpResponse(null, { status: 500 })))
      const { result } = setup()
      await waitFor(() => expect(result.current.loadError).toBe('errors.generic'))
    })
  })

  it('applyRegions writes ?region= and keeps other filters; an empty list clears it', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.regionOptions).toBeDefined())
    act(() => result.current.handlers.applyRegions(['LVIV', 'KYIV']))
    await waitFor(() => expect(search).toBe('?region=LVIV%2CKYIV'))
    expect(result.current.selectedRegions).toEqual(['LVIV', 'KYIV'])
    expect(result.current.activeFilterCount).toBe(2)
    act(() => result.current.handlers.applyRegions([]))
    await waitFor(() => expect(search).toBe(''))
  })

  describe('musicians first (D-154) and what a tap on a type says (D-155)', () => {
    const count = (...ds: string[]) => FIXTURE_PINS.filter((p) => p.disciplines.some((d) => ds.includes(d))).length

    it('a first visit opens on the musicians: ?discipline=MUSIC, ♪ pressed, only musicians drawn', async () => {
      const { result } = setup(undefined, '/')
      await waitFor(() => expect(search).toBe('?discipline=MUSIC'))
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['MUSIC']))
      await waitFor(() => expect(result.current.dotPins).toHaveLength(MUSICIANS))
      expect(result.current.dotPins.every((p) => p.disciplines.includes('MUSIC'))).toBe(true)
      // the rest came in the background: another type is there at once
      act(() => result.current.handlers.toggleDiscipline('PAINTING'))
      await waitFor(() => expect(result.current.dotPins).toHaveLength(count('MUSIC', 'PAINTING')))
    })

    it('keeps a selection the address has, and keeps the other parameters', async () => {
      const { result } = setup(undefined, '/?discipline=PAINTING')
      await waitFor(() => expect(result.current.dotPins).toHaveLength(count('PAINTING')))
      expect(search).toBe('?discipline=PAINTING')
      const lviv = setup(undefined, '/?region=LVIV')
      await waitFor(() => expect(search).toBe('?region=LVIV&discipline=MUSIC'))
      await waitFor(() => expect(lviv.result.current.selectedRegions).toEqual(['LVIV']))
    })

    it('a musician opened by the address (of any type) opens on everyone', async () => {
      const { result } = setup(undefined, '/?musician=kalush')
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
      expect(result.current.selectedDisciplines).toEqual([])
    })

    it('each tap says what changed: the first type, one more, one off, none left', async () => {
      const { result } = setup(undefined, '/')
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['MUSIC']))
      act(() => result.current.handlers.toggleDiscipline('PAINTING'))
      expect(result.current.toast).toBe('Вибрано: художники')
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['MUSIC', 'PAINTING']))
      act(() => result.current.handlers.toggleDiscipline('ACTING'))
      expect(result.current.toast).toBe('Вибрано також: актори')
      await waitFor(() => expect(result.current.selectedDisciplines).toHaveLength(3))
      act(() => result.current.handlers.toggleDiscipline('PAINTING'))
      expect(result.current.toast).toBe('Прибрано: художники')
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['MUSIC', 'ACTING']))
      act(() => result.current.handlers.toggleDiscipline('ACTING'))
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['MUSIC']))
      act(() => result.current.handlers.toggleDiscipline('MUSIC'))
      expect(result.current.toast).toBe('Показано всіх митців')
      // none chosen: everyone
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
    })
  })

  describe('?musician= deep link', () => {
    const VIEWPORT = { bbox: [22, 44, 41, 53] as [number, number, number, number], zoom: 5.5, center: [31.5, 48.5] as [number, number] }
    function setupAt(url: string, seed?: (client: QueryClient) => void) {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      seed?.(client)
      const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={[url]}>
            <Probe />
            {children}
          </MemoryRouter>
        </QueryClientProvider>
      )
      const hook = renderHook(() => useMapController(), { wrapper })
      const flyTo = vi.fn()
      ;(hook.result.current.mapRef as { current: unknown }).current = { flyTo, fitBounds: vi.fn(), cameraForBounds: vi.fn() }
      act(() => hook.result.current.handlers.onViewport(VIEWPORT))
      return { ...hook, flyTo }
    }

    it('flies to the pin of the slug, opens its preview and drops the param', async () => {
      const { result, flyTo } = setupAt('/?musician=okean-elzy')
      await waitFor(() => expect(result.current.previewPin?.slug).toBe('okean-elzy'))
      expect(flyTo).toHaveBeenCalledTimes(1)
      // the pin as /map/dots has it, ×10⁴ (D-147)
      expect(flyTo.mock.calls[0][0]).toMatchObject({ center: [round4(okeanElzy.lon), round4(okeanElzy.lat)], zoom: 16 })
      expect(result.current.toast).toBeNull()
      expect(player.gesture).not.toHaveBeenCalled()
      await waitFor(() => expect(search).toBe(''))
    })

    it('handles the slug once although a reduced-motion jump reports the new viewport at once (no render loop)', async () => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const { result, flyTo } = setupAt('/?musician=okean-elzy')
      // like MapLibre with duration 0: moveend, hence onViewport, fires inside flyTo, before the URL drops ?musician=
      flyTo.mockImplementation(({ center, zoom }: { center: [number, number]; zoom: number }) =>
        result.current.handlers.onViewport({ zoom, center, bbox: [center[0] - 0.01, center[1] - 0.01, center[0] + 0.01, center[1] + 0.01] }),
      )
      await waitFor(() => expect(result.current.previewPin?.slug).toBe('okean-elzy'))
      await waitFor(() => expect(search).toBe(''))
      expect(flyTo).toHaveBeenCalledTimes(1)
      expect(errors.mock.calls.filter(([m]) => /Maximum update depth/.test(String(m)))).toEqual([])
      errors.mockRestore()
    })

    it('an equal viewport does not re-render (the same camera reported twice)', () => {
      const { result } = setupAt('/')
      const view = { zoom: 5.5, bbox: [22, 44, 41, 53] as [number, number, number, number], center: [31.5, 48.5] as [number, number] }
      act(() => result.current.handlers.onViewport({ ...view }))
      const first = result.current
      act(() => result.current.handlers.onViewport({ zoom: 5.5, bbox: [22, 44, 41, 53], center: [31.5, 48.5] }))
      expect(result.current).toBe(first) // no new render: the hook still returns the same object
    })

    it('a musician without a pin: the window opens by its slug where the camera is, no toast', async () => {
      const { result, flyTo } = setupAt('/?musician=kalush')
      await waitFor(() => expect(result.current.preview).toEqual({ slug: 'kalush' }))
      expect(result.current.previewPin).toBeUndefined()
      expect(result.current.previewId).toBeNull()
      expect(flyTo).not.toHaveBeenCalled()
      expect(result.current.toast).toBeNull()
      await waitFor(() => expect(search).toBe(''))
      act(() => result.current.handlers.closeSheets())
      expect(result.current.preview).toBeUndefined()
    })

    it('a musician without a pin from a loaded list (e.g. «Останні») brings its name, kind and photo along', async () => {
      const { result } = setupAt('/?musician=kalush', (client) =>
        client.setQueryData(['musicians', 'list', RECENT_MUSICIANS], {
          items: [{ id: 'k1', slug: 'kalush', name: 'Kalush', kind: 'BAND', thumbUrl: 'https://img.example/k.jpg', placeName: null, region: null, likesCount: 0, hasAudio: false }],
          page: 0, size: 10, totalItems: 1, totalPages: 1,
        }),
      )
      await waitFor(() =>
        expect(result.current.preview).toEqual({ slug: 'kalush', name: 'Kalush', kind: 'BAND', thumbUrl: 'https://img.example/k.jpg' }),
      )
    })

    it('unknown slug: the window opens by the slug (it says not found inside), no toast, no camera move', async () => {
      const { result, flyTo } = setupAt('/?musician=does-not-exist')
      await waitFor(() => expect(result.current.preview?.slug).toBe('does-not-exist'))
      expect(flyTo).not.toHaveBeenCalled()
      expect(result.current.previewPin).toBeUndefined()
      expect(result.current.toast).toBeNull()
    })

    it('keeps other params when it drops ?musician=', async () => {
      const { result } = setupAt('/?musician=okean-elzy&region=LVIV')
      await waitFor(() => expect(result.current.previewPin).toBeDefined())
      await waitFor(() => expect(search).toBe('?region=LVIV'))
    })
  })

  it('the dots stand for the musicians that match the filters', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
    act(() => result.current.handlers.applyRegions(['LVIV']))
    await waitFor(() => expect(result.current.dotPins).toHaveLength(LVIV_COUNT))
  })

  describe('back from another page', () => {
    // The controller lives on "/" only, like MapPage: going to a profile unmounts it, Back mounts it again.
    function setupRoutes(url = '/') {
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
      const out: { map: ReturnType<typeof useMapController> | null; navigate: ReturnType<typeof useNavigate> | null } = { map: null, navigate: null }
      function MapScreen() {
        out.map = useMapController()
        return null
      }
      function Nav() {
        out.navigate = useNavigate()
        return null
      }
      const view = renderHook(() => null, {
        wrapper: () => (
          <QueryClientProvider client={client}>
            <MemoryRouter initialEntries={[url]}>
              <Probe />
              <Nav />
              <Routes>
                <Route path="/" element={<MapScreen />} />
                <Route path="/m/:slug" element={null} />
              </Routes>
            </MemoryRouter>
          </QueryClientProvider>
        ),
      })
      return { ...view, out }
    }
    const HERE = { bbox: [23.9, 49.8, 24.1, 49.9] as [number, number, number, number], zoom: 13.25, center: [24.0, 49.85] as [number, number] }

    it('a fresh visit opens on the overview (no remembered camera)', () => {
      const { out } = setupRoutes()
      expect(out.map!.initialCamera).toBeNull()
    })

    it('restores the camera and the open preview of this history entry', async () => {
      const { out } = setupRoutes()
      act(() => out.map!.handlers.onViewport(HERE))
      act(() => out.map!.handlers.onPin(okeanElzy, 'mouse'))
      await waitFor(() => expect(out.map!.previewPin?.slug).toBe('okean-elzy'))
      act(() => out.navigate!('/m/okean-elzy'))
      expect(out.map).not.toBeNull()
      out.map = null
      act(() => out.navigate!(-1))
      await waitFor(() => expect(out.map).not.toBeNull())
      expect(out.map!.initialCamera).toEqual({ center: HERE.center, zoom: HERE.zoom })
      await waitFor(() => expect(out.map!.previewPin?.slug).toBe('okean-elzy'))
      expect(player.gesture).not.toHaveBeenCalled() // the preview comes back without playing
    })

    it('restores the window of a musician without a pin', async () => {
      const { out } = setupRoutes()
      act(() => out.map!.handlers.onViewport(HERE))
      act(() => out.navigate!('/?musician=kalush'))
      await waitFor(() => expect(out.map!.preview?.slug).toBe('kalush'))
      await waitFor(() => expect(search).toBe(''))
      act(() => out.navigate!('/m/other'))
      out.map = null
      act(() => out.navigate!(-1))
      await waitFor(() => expect(out.map).not.toBeNull())
      await waitFor(() => expect(out.map!.preview).toEqual({ slug: 'kalush' }))
      expect(out.map!.previewPin).toBeUndefined()
    })

    it('a remembered camera wins over ?region= (the user had moved on from it)', async () => {
      const { out } = setupRoutes('/?region=LVIV')
      act(() => out.map!.handlers.onViewport(HERE))
      act(() => out.navigate!('/m/okean-elzy'))
      out.map = null
      act(() => out.navigate!(-1))
      await waitFor(() => expect(out.map).not.toBeNull())
      expect(out.map!.initialCamera).toEqual({ center: HERE.center, zoom: HERE.zoom })
      // the first visit opened on the musicians (D-154); Back keeps that
      expect(search).toBe('?region=LVIV&discipline=MUSIC')
    })
  })

  describe('random music (D-96…D-100)', () => {
    const KHARKIV_ONLY_TRACK = 'zhadan-i-sobaky' // the only musician with a track in Kharkiv oblast (fixtures)

    it('plays a random musician with a track among the filtered pins, and its pin counts as playing', async () => {
      const { result } = setup()
      await waitFor(() => expect(result.current.regionOptions).toBeDefined())
      act(() => result.current.handlers.applyRegions(['KHARKIV']))
      await waitFor(() => expect(result.current.dotPins.every((p) => p.region === 'KHARKIV')).toBe(true))
      act(() => result.current.handlers.playRadio())
      await waitFor(() => expect(result.current.radio.status).toBe('playing'))
      const radio = result.current.radio as { pin: MapPin }
      expect(radio.pin.slug).toBe(KHARKIV_ONLY_TRACK)
      expect(result.current.playingId).toBe(radio.pin.id)
      expect(player.stop).toHaveBeenCalled() // a fragment does not play over it
    })

    it('a filter without music says so in a toast and opens nothing', async () => {
      const { result } = setup()
      await waitFor(() => expect(result.current.regionOptions).toBeDefined())
      act(() => result.current.handlers.applyRegions(['VOLYN']))
      await waitFor(() => expect(result.current.dotPins.every((p) => p.region === 'VOLYN')).toBe(true))
      act(() => result.current.handlers.playRadio())
      await waitFor(() => expect(result.current.toast).toBe('Немає музики для цих фільтрів'))
      expect(result.current.radio.status).toBe('closed')
    })

    it('muted, ▶ turns the sound on first; muting stops and closes the player', async () => {
      const { result } = setup()
      await waitFor(() => expect(result.current.dotPins.length).toBeGreaterThan(0))
      act(() => result.current.handlers.toggleSound())
      expect(result.current.muted).toBe(true)
      act(() => result.current.handlers.playRadio())
      expect(result.current.muted).toBe(false)
      await waitFor(() => expect(result.current.radio.status).toBe('playing'))
      act(() => result.current.handlers.toggleSound())
      expect(result.current.muted).toBe(true)
      expect(result.current.radio.status).toBe('closed')
    })

    it('× closes it', async () => {
      const { result } = setup()
      await waitFor(() => expect(result.current.dotPins.length).toBeGreaterThan(0))
      act(() => result.current.handlers.playRadio())
      await waitFor(() => expect(result.current.radio.status).toBe('playing'))
      act(() => result.current.handlers.closeRadio())
      expect(result.current.radio.status).toBe('closed')
      expect(result.current.playingId).toBeNull()
    })

    it('while it plays, a fragment does not start over it: hover is ignored, a tap only opens the profile', async () => {
      const { result } = setup()
      await waitFor(() => expect(result.current.dotPins.length).toBeGreaterThan(0))
      act(() => result.current.handlers.playRadio())
      await waitFor(() => expect(result.current.radio.status).toBe('playing'))
      result.current.handlers.onHoverStart('x')
      expect(player.pointerEnter).not.toHaveBeenCalled()
      act(() => result.current.handlers.onPin(okeanElzy, 'tap'))
      expect(player.gesture).not.toHaveBeenCalled()
      await waitFor(() => expect(result.current.previewPin?.slug).toBe('okean-elzy'))
    })

    it('📍 flies to the pin at zoom 15, without opening the profile (D-100)', async () => {
      const { result } = setup()
      const flyTo = vi.fn()
      ;(result.current.mapRef as { current: unknown }).current = { flyTo, fitBounds: vi.fn(), cameraForBounds: vi.fn() }
      act(() => result.current.handlers.showOnMap(okeanElzy))
      expect(flyTo).toHaveBeenCalledWith(expect.objectContaining({ center: [okeanElzy.lon, okeanElzy.lat], zoom: 15 }))
      expect(result.current.previewPin).toBeUndefined()
    })
  })

  describe('APPROVED DOTS_PIN (D-91…D-93)', () => {
    const dots = loadDesignConfig({
      schemaVersion: 1,
      decisions: { 'map.aggregation': { variant: 'DOTS_PIN', status: 'APPROVED' } },
    })
    const UKRAINE = { zoom: 5.5, bbox: [22, 44, 41, 53] as [number, number, number, number], center: [31.5, 48.5] as [number, number] }
    const LVIV_PINS = { zoom: 10.5, bbox: [23.9, 49.7, 24.2, 49.95] as [number, number, number, number], center: [24.03, 49.84] as [number, number] }

    it('the overview is dots: no markers, every filtered pin a dot', async () => {
      const { result } = setup(dots)
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
      act(() => result.current.handlers.onViewport(UKRAINE))
      expect(result.current.level).toBe('DOTS')
      expect(result.current.dots).toBe(true)
      expect(result.current.items).toEqual([])
      expect(result.current.showBack).toBe(false)
      act(() => result.current.handlers.applyRegions(['LVIV']))
      await waitFor(() => expect(result.current.dotPins).toHaveLength(LVIV_COUNT))
      expect(result.current.dotPins.every((p) => p.region === 'LVIV')).toBe(true)
    })

    it('the artist types at the bottom (D-153) toggle ?discipline=, any of them matches, the regions stay', async () => {
      const { result } = setup(dots)
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
      act(() => result.current.handlers.applyRegions(['LVIV']))
      await waitFor(() => expect(result.current.dotPins).toHaveLength(LVIV_COUNT))
      const has = (...ds: string[]) => (p: { region: string; disciplines?: readonly string[] }) =>
        p.region === 'LVIV' && (p.disciplines ?? []).some((d) => ds.includes(d))
      const music = FIXTURE_PINS.filter(has('MUSIC')).length
      const either = FIXTURE_PINS.filter(has('MUSIC', 'PAINTING')).length
      expect(music).toBeGreaterThan(0)
      expect(music).toBeLessThan(LVIV_COUNT)

      act(() => result.current.handlers.toggleDiscipline('MUSIC'))
      await waitFor(() => expect(search).toBe('?region=LVIV&discipline=MUSIC'))
      expect(result.current.selectedDisciplines).toEqual(['MUSIC'])
      expect(result.current.selectedRegions).toEqual(['LVIV'])
      expect(result.current.activeFilterCount).toBe(2)
      expect(result.current.dotPins).toHaveLength(music)

      act(() => result.current.handlers.toggleDiscipline('PAINTING'))
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['MUSIC', 'PAINTING']))
      expect(result.current.dotPins).toHaveLength(either)
      expect(result.current.activeFilterCount).toBe(3)

      act(() => result.current.handlers.toggleDiscipline('MUSIC'))
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['PAINTING']))
      expect(result.current.dotPins.every(has('PAINTING'))).toBe(true)
      act(() => result.current.handlers.toggleDiscipline('PAINTING'))
      // none on: every artist of the chosen regions again
      await waitFor(() => expect(search).toBe('?region=LVIV'))
      expect(result.current.selectedDisciplines).toEqual([])
      expect(result.current.dotPins).toHaveLength(LVIV_COUNT)
    })

    it('the sheet and the bar share one selection: «Тип митця» applied is what the bar shows, and the bar adds to it', async () => {
      const { result } = setup(dots)
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
      act(() => result.current.handlers.applyRegions([], ['LITERATURE']))
      await waitFor(() => expect(result.current.selectedDisciplines).toEqual(['LITERATURE']))
      act(() => result.current.handlers.toggleDiscipline('ACTING'))
      await waitFor(() => expect(search).toBe('?discipline=LITERATURE%2CACTING'))
      const either = FIXTURE_PINS.filter((p) => (p.disciplines ?? []).some((d) => d === 'LITERATURE' || d === 'ACTING')).length
      expect(result.current.dotPins).toHaveLength(either)
    })

    it('from the place threshold on: single pins only, those with room; never a cluster or a number (D-105, D-106)', async () => {
      const { result } = setup(dots)
      await waitFor(() => expect(result.current.dotPins.length).toBeGreaterThan(0))
      act(() => result.current.handlers.onViewport(LVIV_PINS))
      expect(result.current.level).toBe('PIN')
      const pins = result.current.items
      expect(pins.length).toBeGreaterThan(0)
      expect(pins.every((i) => i.kind === 'pin')).toBe(true)
      // the rest of Lviv stays dots: fewer avatars than pins in view
      const inView = result.current.dotPins.filter((p) => p.lon >= 23.9 && p.lon <= 24.2 && p.lat >= 49.7 && p.lat <= 49.95)
      expect(pins.length).toBeLessThan(inView.length)
      expect(result.current.showBack).toBe(true)
      // closer, more of them have room
      act(() => result.current.handlers.onViewport({ ...LVIV_PINS, zoom: 12.5 }))
      expect(result.current.items.length).toBeGreaterThan(pins.length)
    })

    it('the selected pin is an avatar whatever is around it, and so is the playing one', async () => {
      const { result } = setup(dots)
      await waitFor(() => expect(result.current.dotPins.length).toBeGreaterThan(0))
      act(() => result.current.handlers.onViewport(LVIV_PINS))
      const lviv = result.current.dotPins.filter((p) => p.lon >= 23.9 && p.lon <= 24.2 && p.lat >= 49.7 && p.lat <= 49.95).map(pinAt)
      const shown = new Set(result.current.items.map((i) => (i.kind === 'pin' ? i.pin.id : '')))
      const hidden = lviv.find((p) => !shown.has(p.id))!
      act(() => result.current.handlers.onPin(hidden, 'mouse'))
      await waitFor(() => expect(result.current.items.some((i) => i.kind === 'pin' && i.pin.id === hidden.id)).toBe(true))
      expect(result.current.items[0]).toMatchObject({ kind: 'pin', pin: { id: hidden.id } })
    })

    it('the dot scale for the morph follows the zoom (D-108)', async () => {
      const { result } = setup(dots)
      act(() => result.current.handlers.onViewport(LVIV_PINS))
      const at = result.current.dotScale!
      act(() => result.current.handlers.onViewport({ ...LVIV_PINS, zoom: 15 }))
      expect(result.current.dotScale!).toBeGreaterThan(at)
      expect(result.current.dotScale!).toBeLessThan(1)
    })

    it('a tap on a dot past the threshold brings it two zooms closer, up to the map’s top zoom (D-106)', async () => {
      const { result } = setup(dots)
      const easeTo = vi.fn()
      ;(result.current.mapRef as { current: unknown }).current = { easeTo }
      await waitFor(() => expect(result.current.loading).toBe(false))
      act(() => result.current.handlers.onViewport({ ...LVIV_PINS, zoom: 12 }))
      act(() => result.current.handlers.onDots([24.03, 49.84]))
      expect(easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ center: [24.03, 49.84], zoom: 14 }))
      act(() => result.current.handlers.onViewport({ ...LVIV_PINS, zoom: 16.2 }))
      act(() => result.current.handlers.onDots([24.03, 49.84]))
      expect(easeTo).toHaveBeenLastCalledWith(expect.objectContaining({ zoom: 17 }))
    })

    it('a tap on the dots eases to the tap at half a zoom past the place threshold', async () => {
      const { result } = setup(dots)
      const easeTo = vi.fn()
      ;(result.current.mapRef as { current: unknown }).current = { easeTo }
      await waitFor(() => expect(result.current.loading).toBe(false))
      act(() => result.current.handlers.onDots([24.03, 49.84]))
      expect(easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [24.03, 49.84], zoom: 10.5 }))
      expect(easeTo.mock.calls[0][0].duration).toBeGreaterThan(0)
    })

    it('with reduced motion the tap jumps there at once', async () => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce') }))
      const { result } = setup(dots)
      const easeTo = vi.fn()
      ;(result.current.mapRef as { current: unknown }).current = { easeTo }
      await waitFor(() => expect(result.current.loading).toBe(false))
      act(() => result.current.handlers.onDots([30.52, 50.45]))
      expect(easeTo).toHaveBeenCalledWith(expect.objectContaining({ center: [30.52, 50.45], zoom: 10.5, duration: 0 }))
    })

    it('other modes have no dots', () => {
      const { result } = setup()
      expect(result.current.dots).toBe(false)
    })
  })

  describe('CHOROPLETH_PLACE_PIN (an alternative of the catalog)', () => {
    const approved = loadDesignConfig({
      schemaVersion: 1,
      decisions: {
        'map.aggregation': { variant: 'CHOROPLETH_PLACE_PIN', status: 'APPROVED' },
        'map.initial-view': { variant: 'UKRAINE_WITH_NEAR_ME_PROMPT', status: 'APPROVED' },
      },
    })
    const UKRAINE = { zoom: 5.5, bbox: [22, 44, 41, 53] as [number, number, number, number], center: [31.5, 48.5] as [number, number] }
    const LVIV_PLACES = { zoom: 8.5, bbox: [23, 49, 25, 50.5] as [number, number, number, number], center: [24, 49.8] as [number, number] }

    it('shades every region by its count at region level, with numerals and the legend', async () => {
      const { result } = setup(approved)
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
      act(() => result.current.handlers.onViewport(UKRAINE))
      expect(result.current.level).toBe('REGION')
      expect(result.current.numeralRegions).toBe(true)
      const opacity = result.current.fillOpacity
      expect(Object.keys(opacity)).toHaveLength(27)
      expect(opacity.KYIV_CITY).toBeCloseTo(0.6) // most musicians: darkest
      expect(opacity.SEVASTOPOL_CITY).toBeCloseTo(0.15) // fewest: lightest
      expect(opacity.LVIV).toBeGreaterThan(opacity.ODESA)
    })

    it('drops the shading below region level; a selected region still stands out', async () => {
      const { result } = setup(approved)
      await waitFor(() => expect(result.current.regionOptions).toBeDefined())
      act(() => result.current.handlers.applyRegions(['LVIV']))
      act(() => result.current.handlers.onViewport(LVIV_PLACES))
      expect(result.current.level).toBe('PLACE')
      await waitFor(() => expect(result.current.fillOpacity).toEqual({ LVIV: 0.35 }))
    })

    it('the PROPOSED default (REGION_PLACE_PIN) has neither', async () => {
      const { result } = setup()
      await waitFor(() => expect(result.current.dotPins).toHaveLength(FIXTURE_PINS.length))
      act(() => result.current.handlers.onViewport(UKRAINE))
      expect(result.current.level).toBe('REGION')
      expect(result.current.numeralRegions).toBe(false)
      expect(result.current.fillOpacity).toEqual({})
    })
  })
})
