import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../api/types.gen'
import { DOTS_LAYER_ID, PinDots } from './PinDots'

type MapPin = components['schemas']['MapPin']

const sources: Record<string, unknown>[] = []
const layers: Record<string, unknown>[] = []
vi.mock('react-map-gl/maplibre', () => ({
  Source: (props: Record<string, unknown> & { children?: ReactNode }) => {
    sources.push(props)
    return <>{props.children}</>
  },
  Layer: (props: Record<string, unknown>) => {
    layers.push(props)
    return null
  },
}))

const pin = (id: string, lon: number, lat: number): MapPin => ({
  id, slug: id, name: id, kind: 'PERSON', lon, lat, region: 'LVIV', placeId: 'Q36036', hasAudio: false, hasTrack: false,
})

afterEach(() => {
  cleanup()
  sources.length = 0
  layers.length = 0
})

describe('PinDots', () => {
  it('draws one dot per pin it is given (the filtered pins), as a WebGL circle layer', () => {
    const pins = [pin('a', 24.03, 49.84), pin('b', 25.15, 49.65), pin('c', 30.72, 46.48)]
    render(<PinDots pins={pins} placeMaxZoom={10} />)
    const data = sources.at(-1)!.data as GeoJSON.FeatureCollection<GeoJSON.Point>
    expect(sources.at(-1)!.type).toBe('geojson')
    expect(data.features.map((f) => f.geometry.coordinates)).toEqual([[24.03, 49.84], [25.15, 49.65], [30.72, 46.48]])
    const layer = layers.at(-1)!
    expect(layer).toMatchObject({ id: DOTS_LAYER_ID, type: 'circle' })
  })

  it('is gone from the place threshold: hidden at placeMaxZoom, fading out over the 0.6 zoom before it (D-92)', () => {
    render(<PinDots pins={[pin('a', 24, 49)]} placeMaxZoom={10} />)
    const layer = layers.at(-1)! as { maxzoom: number; paint: Record<string, unknown> }
    expect(layer.maxzoom).toBe(10)
    expect(layer.paint['circle-opacity']).toEqual(['interpolate', ['linear'], ['zoom'], 9.4, 1, 10, 0])
    expect(layer.paint['circle-stroke-opacity']).toEqual(layer.paint['circle-opacity'])
    expect(layer.paint['circle-stroke-width']).toBe(1)
  })

  it('the source follows the filter: fewer pins, fewer dots', () => {
    const { rerender } = render(<PinDots pins={[pin('a', 24, 49), pin('b', 30, 46)]} placeMaxZoom={10} />)
    rerender(<PinDots pins={[pin('b', 30, 46)]} placeMaxZoom={10} />)
    const data = sources.at(-1)!.data as GeoJSON.FeatureCollection
    expect(data.features).toHaveLength(1)
  })
})
