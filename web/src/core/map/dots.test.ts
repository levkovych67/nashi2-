import { describe, expect, it } from 'vitest'
import { DOT_RADIUS_STOPS, DOT_RING_PX, dotDiameter, dotRadius, dotRadiusExpression, dotScale } from './dots'

describe('dot radius (D-107)', () => {
  it('grows gently with the zoom, the same in JS as in the map layer', () => {
    expect(dotRadius(5)).toBe(2.5)
    expect(dotRadius(10)).toBe(4)
    expect(dotRadius(7.5)).toBeCloseTo(3.25, 6)
    for (let z = 5; z < 17; z += 0.5) expect(dotRadius(z + 0.5)).toBeGreaterThan(dotRadius(z))
    expect(dotRadius(17)).toBeLessThanOrEqual(8)
    expect(dotRadiusExpression()).toEqual(['interpolate', ['linear'], ['zoom'], ...DOT_RADIUS_STOPS.flat()])
  })

  it('holds its size outside the stops', () => {
    expect(dotRadius(2)).toBe(dotRadius(DOT_RADIUS_STOPS[0][0]))
    expect(dotRadius(22)).toBe(dotRadius(DOT_RADIUS_STOPS.at(-1)![0]))
  })

  it('the whole dot is its fill and the 1 px ring outside it', () => {
    expect(DOT_RING_PX).toBe(1)
    expect(dotDiameter(10)).toBe(2 * 4 + 2)
  })

  it('dot scale: the fill of the dot over the pin face, where the morph starts (D-108)', () => {
    expect(dotScale(10, 36)).toBeCloseTo(8 / 36, 6)
    expect(dotScale(5, 36)).toBeCloseTo(5 / 36, 6)
  })
})
