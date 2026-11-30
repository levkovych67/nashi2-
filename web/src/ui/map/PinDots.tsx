import type { ExpressionSpecification } from 'maplibre-gl'
import { memo, useMemo } from 'react'
import { Layer, Source } from 'react-map-gl/maplibre'
import type { components } from '../../api/types.gen'
import { useOverlayColors } from './MapOverlays'

type MapPin = components['schemas']['MapPin']

export const DOTS_LAYER_ID = 'nashi-pin-dots'
/** The dots fade out over this much zoom before the place threshold, where the pins pop up instead (D-92, D-94). */
const FADE_ZOOM = 0.6
/** Radius by zoom: small on the overview of Ukraine, a little larger just before a city opens into pins. */
const OVERVIEW_ZOOM = 5
const OVERVIEW_RADIUS = 2.5
const CITY_RADIUS = 4

/**
 * map.aggregation = DOTS_PIN, level DOTS: every filtered pin as a dot of one MapLibre circle layer (WebGL, no DOM: 1 800
 * markers would slow phones down). The accent colour of the theme with a 1 px ring of the surface colour, both read from
 * the --n-* tokens again on a theme switch. Hidden from the place threshold on (`maxzoom`), so they never stand under
 * the pins or catch a tap there.
 */
export const PinDots = memo(function PinDots({ pins, placeMaxZoom }: { pins: MapPin[]; placeMaxZoom: number }) {
  const colors = useOverlayColors()
  const data = useMemo<GeoJSON.FeatureCollection<GeoJSON.Point>>(
    () => ({
      type: 'FeatureCollection',
      features: pins.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: {} })),
    }),
    [pins],
  )
  const paint = useMemo(() => {
    const opacity: ExpressionSpecification = ['interpolate', ['linear'], ['zoom'], placeMaxZoom - FADE_ZOOM, 1, placeMaxZoom, 0]
    const radius: ExpressionSpecification = [
      'interpolate', ['linear'], ['zoom'], OVERVIEW_ZOOM, OVERVIEW_RADIUS, placeMaxZoom - FADE_ZOOM, CITY_RADIUS,
    ]
    return {
      'circle-color': colors.dot,
      'circle-radius': radius,
      'circle-stroke-color': colors.dotRing,
      'circle-stroke-width': 1,
      'circle-opacity': opacity,
      'circle-stroke-opacity': opacity,
    }
  }, [colors, placeMaxZoom])
  return (
    <Source id="nashi-pins" type="geojson" data={data}>
      <Layer id={DOTS_LAYER_ID} type="circle" maxzoom={placeMaxZoom} paint={paint} />
    </Source>
  )
})
