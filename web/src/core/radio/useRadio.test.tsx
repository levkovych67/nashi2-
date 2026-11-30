import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import pinsFile from '../../../../contracts/fixtures/map-pins.json'
import { server } from '../../api/mocks/node'
import type { components } from '../../api/types.gen'
import { useRadio } from './useRadio'

type MapPin = components['schemas']['MapPin']

// the radio pool of the fixtures: six musicians with a Deezer track (contracts/fixtures/radio-demo.json)
const pins = pinsFile.pins as MapPin[]
const pool = pins.filter((p) => p.hasTrack)
const bySlug = (slug: string) => pins.find((p) => p.slug === slug)!

function setup(rng: () => number = Math.random) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const onEmpty = vi.fn()
  const onError = vi.fn()
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>
  const hook = renderHook(() => useRadio({ onEmpty, onError, rng }), { wrapper })
  return { ...hook, onEmpty, onError, client }
}

afterEach(() => vi.restoreAllMocks())

describe('useRadio (D-97, D-98)', () => {
  it('is closed until asked; next picks a musician with a track, loads its profile and plays a Deezer track', async () => {
    const { result } = setup()
    expect(result.current.state).toEqual({ status: 'closed' })
    act(() => result.current.next(pool))
    expect(result.current.state.status).toBe('loading')
    await waitFor(() => expect(result.current.state.status).toBe('playing'))
    const state = result.current.state as Extract<typeof result.current.state, { status: 'playing' }>
    expect(pool.map((p) => p.id)).toContain(state.pin.id)
    expect(state.track).toMatchObject({ provider: 'DEEZER', kind: 'TRACK' })
  })

  it('shares the profile query: the details stay in the cache under the profile key', async () => {
    const { result, client } = setup(() => 0)
    act(() => result.current.next([bySlug('dakhabrakha')]))
    await waitFor(() => expect(result.current.state.status).toBe('playing'))
    expect(client.getQueryData(['musicians', 'detail', 'dakhabrakha'])).toMatchObject({ slug: 'dakhabrakha' })
  })

  it('next changes the musician and does not come back to the last five', async () => {
    const { result } = setup()
    const played: string[] = []
    for (let i = 0; i < 5; i++) {
      act(() => result.current.next(pool))
      await waitFor(() => expect(result.current.state.status).toBe('playing'))
      played.push((result.current.state as { pin: MapPin }).pin.id)
    }
    expect(new Set(played).size).toBe(5)
  })

  it('prepare picks the next musician ahead and warms its profile: next then plays it without a new request', async () => {
    const asked: string[] = []
    server.events.on('request:start', ({ request }) => {
      const m = /\/musicians\/([^/?]+)$/.exec(new URL(request.url).pathname)
      if (m) asked.push(decodeURIComponent(m[1]))
    })
    const { result } = setup(() => 0)
    act(() => result.current.prepare(pool))
    await waitFor(() => expect(asked).toHaveLength(1))
    const ready = asked[0]
    act(() => result.current.next(pool))
    await waitFor(() => expect(result.current.state.status).toBe('playing'))
    expect((result.current.state as { pin: MapPin }).pin.slug).toBe(ready)
    expect(asked.filter((slug) => slug === ready)).toHaveLength(1) // the cached profile, no second request
    server.events.removeAllListeners()
  })

  it('once a track plays, the one after it is prepared (a shuffle starts without waiting)', async () => {
    const asked: string[] = []
    server.events.on('request:start', ({ request }) => {
      const m = /\/musicians\/([^/?]+)$/.exec(new URL(request.url).pathname)
      if (m) asked.push(decodeURIComponent(m[1]))
    })
    const { result } = setup()
    act(() => result.current.next(pool))
    await waitFor(() => expect(result.current.state.status).toBe('playing'))
    const playing = (result.current.state as { pin: MapPin }).pin.slug
    await waitFor(() => expect(asked.length).toBeGreaterThanOrEqual(2))
    const ahead = asked.at(-1)!
    expect(ahead).not.toBe(playing)
    act(() => result.current.next(pool))
    await waitFor(() => expect((result.current.state as { pin?: MapPin }).pin?.slug).toBe(ahead))
    server.events.removeAllListeners()
  })

  it('a prepared musician no longer among the pins (the filters changed) is not played', async () => {
    const { result } = setup(() => 0)
    act(() => result.current.prepare(pool))
    const others = pool.slice(1)
    act(() => result.current.next(others))
    await waitFor(() => expect(result.current.state.status).toBe('playing'))
    expect(others.map((p) => p.id)).toContain((result.current.state as { pin: MapPin }).pin.id)
  })

  it('an empty pool says so and stays closed', () => {
    const { result, onEmpty } = setup()
    act(() => result.current.next(pins.filter((p) => !p.hasTrack).slice(0, 50)))
    expect(onEmpty).toHaveBeenCalledTimes(1)
    expect(result.current.state).toEqual({ status: 'closed' })
  })

  it('close stops it, also while a profile is still loading (its answer is dropped)', async () => {
    const { result } = setup()
    act(() => result.current.next(pool))
    act(() => result.current.close())
    expect(result.current.state).toEqual({ status: 'closed' })
    await new Promise((r) => setTimeout(r, 50))
    expect(result.current.state).toEqual({ status: 'closed' })
  })

  it('a quick second next wins over the first', async () => {
    const { result } = setup()
    act(() => result.current.next([bySlug('dakhabrakha')]))
    act(() => result.current.next([bySlug('mertvyi-piven')]))
    await waitFor(() => expect(result.current.state.status).toBe('playing'))
    await new Promise((r) => setTimeout(r, 50))
    expect((result.current.state as { pin: MapPin }).pin.slug).toBe('mertvyi-piven')
  })

  it('a profile without a playable track: tries others, then says there is no music', async () => {
    server.use(
      http.get('*/musicians/:slug', ({ params }) =>
        HttpResponse.json({ slug: params.slug, materials: { clips: [], works: [], videos: [], music: [] } }),
      ),
    )
    const { result, onEmpty } = setup()
    act(() => result.current.next(pool))
    await waitFor(() => expect(onEmpty).toHaveBeenCalledTimes(1))
    expect(result.current.state).toEqual({ status: 'closed' })
  })

  it('a failed load reports the error and closes', async () => {
    server.use(http.get('*/musicians/:slug', () => HttpResponse.error()))
    const { result, onError } = setup()
    act(() => result.current.next(pool))
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1))
    expect(result.current.state).toEqual({ status: 'closed' })
  })
})
