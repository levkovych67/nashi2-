import { describe, expect, it } from 'vitest'
import pinsFile from '../../../../contracts/fixtures/map-pins.json'
import type { components } from '../../api/types.gen'
import type { BBox } from './aggregation'
import { expandBBox, placeAvatars } from './avatars'
import { mercatorX, mercatorY, TILE_SIZE } from './mercator'

type MapPin = components['schemas']['MapPin']

const FOOTPRINT = 44
const pin = (id: string, lon: number, lat: number, over: Partial<MapPin> = {}): MapPin => ({
  id, slug: id, name: id, kind: 'PERSON', lon, lat, region: 'KYIV_CITY', placeId: 'Q1899', hasAudio: false, hasTrack: false, disciplines: ['MUSIC'], ...over,
})
const px = (p: MapPin, zoom: number): [number, number] => {
  const world = TILE_SIZE * 2 ** zoom
  return [mercatorX(p.lon) * world, mercatorY(p.lat) * world]
}
const minDistance = (pins: MapPin[], zoom: number) => {
  let min = Infinity
  for (let i = 0; i < pins.length; i++)
    for (let j = i + 1; j < pins.length; j++) {
      const [ax, ay] = px(pins[i], zoom)
      const [bx, by] = px(pins[j], zoom)
      min = Math.min(min, Math.hypot(ax - bx, ay - by))
    }
  return min
}

// Kyiv from the fixtures: 600+ musicians, the densest city of the mock
const kyiv = (pinsFile.pins as MapPin[]).filter((p) => p.region === 'KYIV_CITY')
const KYIV: BBox = [30.2, 50.3, 30.85, 50.6]
const WIDE: BBox = [-180, -85, 180, 85]

describe('placeAvatars (D-106)', () => {
  it('no two avatars it keeps are closer than the footprint', () => {
    for (const zoom of [10, 11.5, 13, 15]) {
      const kept = placeAvatars(kyiv, KYIV, zoom, { footprintPx: FOOTPRINT })
      expect(kept.length).toBeGreaterThan(1)
      expect(minDistance(kept, zoom)).toBeGreaterThanOrEqual(FOOTPRINT)
    }
  })

  it('zooming in frees room: more avatars at every step', () => {
    const counts = [10, 11, 12, 13, 14].map((zoom) => placeAvatars(kyiv, WIDE, zoom, { footprintPx: FOOTPRINT }).length)
    for (let i = 1; i < counts.length; i++) expect(counts[i]).toBeGreaterThan(counts[i - 1])
    expect(counts.at(-1)).toBeLessThanOrEqual(kyiv.length)
  })

  it('priority: a photo beats no photo, a track beats nothing, then a stable hash of the id', () => {
    // three pins on the same spot: only one stays
    const plain = pin('plain', 30.5, 50.45)
    const track = pin('track', 30.5, 50.45, { hasTrack: true })
    const photo = pin('photo', 30.5, 50.45, { thumbUrl: 'https://img.example/p.jpg' })
    expect(placeAvatars([plain, track, photo], WIDE, 12, { footprintPx: FOOTPRINT }).map((p) => p.id)).toEqual(['photo'])
    expect(placeAvatars([plain, track], WIDE, 12, { footprintPx: FOOTPRINT }).map((p) => p.id)).toEqual(['track'])
    // a photo outranks a track
    expect(placeAvatars([track, photo], WIDE, 12, { footprintPx: FOOTPRINT }).map((p) => p.id)).toEqual(['photo'])
  })

  it('does not depend on the order of the pins (not the database order)', () => {
    const shuffled = [...kyiv].sort((a, b) => (a.slug < b.slug ? 1 : -1))
    const a = placeAvatars(kyiv, KYIV, 12, { footprintPx: FOOTPRINT }).map((p) => p.id)
    const b = placeAvatars(shuffled, KYIV, 12, { footprintPx: FOOTPRINT }).map((p) => p.id)
    expect(b).toEqual(a)
    // equal rank on the same spot: the hash decides, whichever comes first
    const x = pin('x', 30.5, 50.45)
    const y = pin('y', 30.5, 50.45)
    expect(placeAvatars([x, y], WIDE, 12, { footprintPx: FOOTPRINT })).toEqual(placeAvatars([y, x], WIDE, 12, { footprintPx: FOOTPRINT }))
  })

  it('the selected and the playing pin are always avatars, first, even on top of a pin with a photo or of each other', () => {
    const photo = pin('photo', 30.5, 50.45, { thumbUrl: 'https://img.example/p.jpg' })
    const selected = pin('selected', 30.5, 50.45)
    const playing = pin('playing', 30.5, 50.45)
    const kept = placeAvatars([photo, selected, playing], WIDE, 12, { footprintPx: FOOTPRINT, always: ['selected', 'playing'] })
    expect(kept.map((p) => p.id)).toEqual(['selected', 'playing'])
    // in a dense city at the threshold zoom, too
    const chosen = kyiv[kyiv.length - 1]
    const dense = placeAvatars(kyiv, KYIV, 10, { footprintPx: FOOTPRINT, always: [chosen.id, null] })
    expect(dense[0].id).toBe(chosen.id)
  })

  it('only pins inside the bbox and its margin, so pins just past the edge are already placed', () => {
    const inside = pin('in', 30.5, 50.45)
    const world = TILE_SIZE * 2 ** 12
    const justOut = pin('edge', 30.6 + (20 * 360) / world, 50.45) // 20 px east of the bbox
    const far = pin('far', 31.5, 50.45)
    const bbox: BBox = [30.4, 50.4, 30.6, 50.5]
    expect(placeAvatars([inside, justOut, far], bbox, 12, { footprintPx: FOOTPRINT }).map((p) => p.id)).toEqual(['in'])
    expect(placeAvatars([inside, justOut, far], bbox, 12, { footprintPx: FOOTPRINT, marginPx: 64 }).map((p) => p.id).sort()).toEqual(['edge', 'in'])
  })

  it('stops at the safety cap of DOM markers', () => {
    expect(placeAvatars(kyiv, WIDE, 17, { footprintPx: FOOTPRINT, max: 25 })).toHaveLength(25)
  })

  it('a phone screen over the densest city holds well under 150 avatars at any zoom (D-109)', () => {
    // 390 × 640 px around the centre of Kyiv
    for (const zoom of [10, 11, 12, 13, 14, 15, 16, 17]) {
      const world = TILE_SIZE * 2 ** zoom
      const [cx, cy] = [mercatorX(30.52), mercatorY(50.45)]
      const lon = (x: number) => x * 360 - 180
      const lat = (y: number) => (360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90
      const phone: BBox = [lon(cx - 195 / world), lat(cy + 320 / world), lon(cx + 195 / world), lat(cy - 320 / world)]
      expect(placeAvatars(kyiv, phone, zoom, { footprintPx: FOOTPRINT }).length).toBeLessThan(150)
    }
  })
})

describe('expandBBox', () => {
  it('grows the bbox by the margin in screen px at that zoom', () => {
    const bbox: BBox = [30, 50, 31, 51]
    const [w, s, e, n] = expandBBox(bbox, 64, 10)
    const world = TILE_SIZE * 2 ** 10
    expect((mercatorX(30) - mercatorX(w)) * world).toBeCloseTo(64, 6)
    expect((mercatorX(e) - mercatorX(31)) * world).toBeCloseTo(64, 6)
    expect((mercatorY(s) - mercatorY(50)) * world).toBeCloseTo(64, 6)
    expect((mercatorY(51) - mercatorY(n)) * world).toBeCloseTo(64, 6)
  })
})
