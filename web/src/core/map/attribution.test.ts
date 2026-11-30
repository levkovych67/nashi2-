import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ATTRIBUTION_COLLAPSE_MS, collapseAttributionLater } from './attribution'

/** MapLibre's compact attribution as it stands right after the style loads: unfolded. */
function mapContainer(): { container: HTMLElement; attrib: HTMLElement } {
  const container = document.createElement('div')
  container.innerHTML =
    '<div class="maplibregl-ctrl-bottom-right"><details open class="maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact maplibregl-compact-show"><summary class="maplibregl-ctrl-attrib-button"></summary><div class="maplibregl-ctrl-attrib-inner">© OpenStreetMap · OpenMapTiles</div></details></div>'
  return { container, attrib: container.querySelector('.maplibregl-ctrl-attrib') as HTMLElement }
}

describe('collapseAttributionLater', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  // OSMF attribution guidelines: the credits may fold away automatically after five seconds, with the (i) left in the
  // corner to bring them back
  it('folds the credits to the (i) after five seconds', () => {
    const { container, attrib } = mapContainer()
    collapseAttributionLater(container)
    vi.advanceTimersByTime(ATTRIBUTION_COLLAPSE_MS - 1)
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(true)
    vi.advanceTimersByTime(1)
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(false)
    // the (i) itself stays
    expect(attrib.classList.contains('maplibregl-compact')).toBe(true)
    expect(ATTRIBUTION_COLLAPSE_MS).toBe(5000)
  })

  // the map's load waits for the tiles, often seconds after the credits show: the five seconds run from the credits
  it('counts the five seconds from when the credits appear', async () => {
    const container = document.createElement('div')
    collapseAttributionLater(container)
    vi.advanceTimersByTime(ATTRIBUTION_COLLAPSE_MS * 2)
    const { attrib } = mapContainer()
    container.append(attrib)
    await Promise.resolve() // the mutation observer's microtask
    vi.advanceTimersByTime(ATTRIBUTION_COLLAPSE_MS - 1)
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(true)
    vi.advanceTimersByTime(1)
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(false)
  })

  it('does nothing once cancelled (the map was unmounted)', () => {
    const { container, attrib } = mapContainer()
    collapseAttributionLater(container)()
    vi.advanceTimersByTime(ATTRIBUTION_COLLAPSE_MS)
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(true)
  })

  it('leaves a non-compact control alone', () => {
    const { container, attrib } = mapContainer()
    attrib.classList.remove('maplibregl-compact')
    collapseAttributionLater(container)
    vi.advanceTimersByTime(ATTRIBUTION_COLLAPSE_MS)
    expect(attrib.classList.contains('maplibregl-compact-show')).toBe(true)
  })
})
