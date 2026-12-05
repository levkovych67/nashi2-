import { cleanup, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { components } from '../../api/types.gen'
import { dotRadiusExpression } from '../../core/map/dots'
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
  disciplines: ['MUSIC'],
})

afterEach(() => {
  cleanup()
  sources.length = 0
  layers.length = 0
})

describe('PinDots', () => {
  it('draws one dot per pin it is given (the filtered pins), as a WebGL circle layer', () => {
    const pins = [pin('a', 24.03, 49.84), pin('b', 25.15, 49.65), pin('c', 30.72, 46.48)]
    render(<PinDots pins={pins} />)
    const data = sources.at(-1)!.data as GeoJSON.FeatureCollection<GeoJSON.Point>
    expect(sources.at(-1)!.type).toBe('geojson')
    expect(data.features.map((f) => f.geometry.coordinates)).toEqual([[24.03, 49.84], [25.15, 49.65], [30.72, 46.48]])
    expect(layers.at(-1)).toMatchObject({ id: DOTS_LAYER_ID, type: 'circle' })
  })

  it('is there at every zoom, under the avatars, its radius the same function as the morph’s (D-107)', () => {
    render(<PinDots pins={[pin('a', 24, 49)]} />)
    const layer = layers.at(-1)! as { maxzoom?: number; minzoom?: number; paint: Record<string, unknown> }
    expect(layer.maxzoom).toBeUndefined()
    expect(layer.minzoom).toBeUndefined()
    expect(layer.paint['circle-opacity']).toBeUndefined()
    expect(layer.paint['circle-radius']).toEqual(dotRadiusExpression())
    expect(layer.paint['circle-stroke-width']).toBe(1)
  })

  it('a dot has the tone of its pin: yellow over light blue over the theme (D-156, D-169)', () => {
    render(
      <PinDots
        pins={[
          { ...pin('a', 24, 49), independenceBorn: true },
          pin('b', 30, 46),
          { ...pin('c', 25, 48), submitted: true },
          { ...pin('d', 26, 47), submitted: true, independenceBorn: true },
        ]}
      />,
    )
    const data = sources.at(-1)!.data as GeoJSON.FeatureCollection
    expect(data.features.map((f) => f.properties)).toEqual([
      { tone: 'independence' },
      { tone: 'default' },
      { tone: 'submitted' },
      { tone: 'submitted' },
    ])
    const paint = (layers.at(-1)! as { paint: Record<string, unknown> }).paint
    const any = expect.any(String)
    expect(paint['circle-color']).toEqual(['match', ['get', 'tone'], 'submitted', any, 'independence', any, any])
    // the yellow keeps a dark edge, the others the ring of the surface
    expect(paint['circle-stroke-color']).toEqual(['match', ['get', 'tone'], 'submitted', any, any])
  })

  it('the source follows the filter: fewer pins, fewer dots', () => {
    const { rerender } = render(<PinDots pins={[pin('a', 24, 49), pin('b', 30, 46)]} />)
    rerender(<PinDots pins={[pin('b', 30, 46)]} />)
    const data = sources.at(-1)!.data as GeoJSON.FeatureCollection
    expect(data.features).toHaveLength(1)
  })
})
