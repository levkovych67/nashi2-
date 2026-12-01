import { describe, expect, it } from 'vitest'
import vector from '../../../../contracts/test-vectors/map-data.json'
import dotsFixture from '../../../../contracts/fixtures/map-dots.json'
import detailsFixture from '../../../../contracts/fixtures/map-details.json'
import pinsFixture from '../../../../contracts/fixtures/map-pins.json'
import type { components } from '../../api/types.gen'
import { DISCIPLINES, decodeDots, joinDetails } from './mapData'

type S = components['schemas']
type Pin = S['MapPin']

const rounded = (p: Pin) => ({ ...p, lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 })
const byPlaceThenId = (a: Pin, b: Pin) => (a.placeId < b.placeId ? -1 : a.placeId > b.placeId ? 1 : a.id < b.id ? -1 : 1)

describe('decodeDots (D-147)', () => {
  it('gives every pin its place, region, coordinates, disciplines and flags, in the order of the columns', () => {
    const points = decodeDots(vector.dots as S['MapDots'])
    expect(points).toHaveLength(vector.pins.length)
    const expected = [...(vector.pins as Pin[])].sort(byPlaceThenId).map(rounded)
    points.forEach((p, i) => {
      const e = expected[i]
      expect(p).toMatchObject({ index: i, placeId: e.placeId, region: e.region, kind: e.kind, hasAudio: e.hasAudio, hasTrack: e.hasTrack, disciplines: e.disciplines })
      expect(p.lat).toBeCloseTo(e.lat, 6)
      expect(p.lon).toBeCloseTo(e.lon, 6)
    })
  })

  it('names the disciplines of the contract in its order', () => {
    expect(DISCIPLINES).toEqual(['MUSIC', 'PAINTING', 'SCULPTURE', 'ARCHITECTURE_DESIGN', 'ACTING', 'DIRECTING', 'LITERATURE', 'DIGITAL_MEDIA'])
    const points = decodeDots(vector.dots as S['MapDots'])
    expect(points.find((p) => p.disciplines.length === 2)?.disciplines).toEqual(['DIRECTING', 'ACTING'])
  })

  it('is empty for an empty map', () => {
    expect(decodeDots({ version: 'v', places: [], regions: [], counts: [], lat: [], lon: [], disciplines: [], flags: [] })).toEqual([])
  })
})

describe('joinDetails (D-147)', () => {
  it('makes the pins of /map/pins back from both columns, with whole avatar URLs', () => {
    const pins = joinDetails(decodeDots(vector.dots as S['MapDots']), vector.details as S['MapDetails'], vector.dots.version)
    const expected = [...(vector.pins as Pin[])].sort(byPlaceThenId).map(rounded)
    expect(pins?.map((p) => ({ ...p, lat: Math.round(p.lat * 1e4) / 1e4, lon: Math.round(p.lon * 1e4) / 1e4 }))).toEqual(expected)
    expect(pins?.find((p) => p.slug === 'oksana-verbytska')?.thumbUrl).toBe(
      'https://cdn.nashi.example/artists/6650f0c2a1b2c3d4e5f60731/0-thumb_a96.jpg',
    )
    expect(pins?.find((p) => p.slug === 'bohdan-oliinyk')).not.toHaveProperty('thumbUrl')
  })

  it('refuses details of another version or length: they are not the same pins', () => {
    const points = decodeDots(vector.dots as S['MapDots'])
    expect(joinDetails(points, { ...(vector.details as S['MapDetails']), version: 'other' }, vector.dots.version)).toBeNull()
    expect(joinDetails(points.slice(1), vector.details as S['MapDetails'], vector.dots.version)).toBeNull()
  })

  it('reads the contract fixtures back into the pins of map-pins.json', () => {
    const pins = joinDetails(decodeDots(dotsFixture as S['MapDots']), detailsFixture as S['MapDetails'], dotsFixture.version)
    expect(pins).toHaveLength(pinsFixture.pins.length)
    const bySlug = new Map((pinsFixture.pins as Pin[]).map((p) => [p.slug, rounded(p)]))
    for (const pin of pins!) {
      const e = bySlug.get(pin.slug)!
      expect({ ...pin, lat: Math.round(pin.lat * 1e4) / 1e4, lon: Math.round(pin.lon * 1e4) / 1e4 }).toEqual(e)
    }
  })
})
