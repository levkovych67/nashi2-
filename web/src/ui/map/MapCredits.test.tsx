import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CREDITS_MS, MapCredits } from './MapCredits'

type Listener = (e: { originalEvent?: Event }) => void

/** Just enough of a MapLibre map: its events. */
function fakeMap() {
  const listeners = new Map<string, Set<Listener>>()
  return {
    on: vi.fn((type: string, fn: Listener) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(fn)),
    off: vi.fn((type: string, fn: Listener) => void listeners.get(type)?.delete(fn)),
    fire: (type: string, e: { originalEvent?: Event } = {}) => listeners.get(type)?.forEach((fn) => fn(e)),
    count: () => [...listeners.values()].reduce((n, set) => n + set.size, 0),
  }
}

const credits = () => screen.getByTestId('map-credits')

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('MapCredits (D-102)', () => {
  it('shows © OpenStreetMap · OpenMapTiles with links to their licence pages when the map opens', () => {
    render(<MapCredits map={fakeMap()} />)
    expect(credits().dataset.hidden).toBeUndefined()
    expect(credits().textContent).toBe('© OpenStreetMap · OpenMapTiles')
    expect(screen.getByRole('link', { name: 'OpenStreetMap' }).getAttribute('href')).toBe('https://www.openstreetmap.org/copyright')
    expect(screen.getByRole('link', { name: 'OpenMapTiles' }).getAttribute('href')).toBe('https://openmaptiles.org/')
  })

  it('fades out completely after five seconds, with no (i) left behind', () => {
    render(<MapCredits map={fakeMap()} />)
    act(() => vi.advanceTimersByTime(CREDITS_MS - 1))
    expect(credits().dataset.hidden).toBeUndefined()
    act(() => vi.advanceTimersByTime(1))
    expect(credits().dataset.hidden).toBe('true')
    expect(credits().getAttribute('aria-hidden')).toBe('true')
    expect(screen.queryByRole('button')).toBeNull()
    expect(CREDITS_MS).toBe(5000)
  })

  it('fades out at the first touch, press or move of the map, whichever comes first', () => {
    for (const [type, e] of [['touchstart', {}], ['mousedown', {}], ['movestart', { originalEvent: new Event('wheel') }]] as const) {
      const map = fakeMap()
      render(<MapCredits map={map} />)
      act(() => map.fire(type, e))
      expect(credits().dataset.hidden).toBe('true')
      cleanup()
    }
  })

  it('a camera move the app makes (no user event behind it) does not count as touching the map', () => {
    const map = fakeMap()
    render(<MapCredits map={map} />)
    act(() => map.fire('movestart', {}))
    expect(credits().dataset.hidden).toBeUndefined()
  })

  it('stops listening once hidden or unmounted', () => {
    const map = fakeMap()
    const { unmount } = render(<MapCredits map={map} />)
    expect(map.count()).toBeGreaterThan(0)
    act(() => map.fire('touchstart'))
    expect(map.count()).toBe(0)
    unmount()
    const again = fakeMap()
    render(<MapCredits map={again} />).unmount()
    expect(again.count()).toBe(0)
  })
})
