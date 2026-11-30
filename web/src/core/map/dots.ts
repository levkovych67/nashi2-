import type { ExpressionSpecification } from 'maplibre-gl'

/**
 * The dots of DOTS_PIN (D-92, D-107): their radius by zoom, [zoom, px] stops interpolated linearly and held outside them.
 * The WebGL layer and the dot → pin morph read the same stops, so the morph starts at exactly the dot's size.
 */
export const DOT_RADIUS_STOPS: readonly [zoom: number, radius: number][] = [
  [5, 2.5],
  [10, 4],
  [17, 6.5],
]
/** The ring of the surface colour around each dot, outside its radius (MapLibre's circle-stroke). */
export const DOT_RING_PX = 1

export function dotRadius(zoom: number): number {
  const stops = DOT_RADIUS_STOPS
  if (zoom <= stops[0][0]) return stops[0][1]
  for (let i = 1; i < stops.length; i++) {
    const [z1, r1] = stops[i]
    if (zoom <= z1) {
      const [z0, r0] = stops[i - 1]
      return r0 + ((r1 - r0) * (zoom - z0)) / (z1 - z0)
    }
  }
  return stops[stops.length - 1][1]
}

/** The whole dot across: its fill and the ring. */
export const dotDiameter = (zoom: number) => 2 * (dotRadius(zoom) + DOT_RING_PX)

/** circle-radius of the dots layer. */
export const dotRadiusExpression = (): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...DOT_RADIUS_STOPS.flat()] as ExpressionSpecification

/**
 * --n-dot-scale (D-108): the dot's fill over the pin face. The morph's first frame scales the pin by it, and its ring is
 * drawn 1 / scale px wide outside, so at that frame the pin is the dot to the pixel.
 */
export const dotScale = (zoom: number, faceDiameter: number) => (2 * dotRadius(zoom)) / faceDiameter
