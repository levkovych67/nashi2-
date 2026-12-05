import type { components } from '../../api/types.gen'

type S = components['schemas']
export type Discipline = S['Discipline']
type MapPin = S['MapPin']

/** `Discipline` of the contract in its order: /map/dots names a discipline by its index here (D-136). */
export const DISCIPLINES: readonly Discipline[] = ['MUSIC', 'PAINTING', 'SCULPTURE', 'ARCHITECTURE_DESIGN', 'ACTING', 'DIRECTING', 'LITERATURE', 'DIGITAL_MEDIA']

const BAND = 1
const AUDIO = 2
const TRACK = 4
/** Born in independent Ukraine (D-156): a light-blue pin and dot. */
const INDEPENDENCE = 8
/** Added by people (D-169): a yellow pin and dot. */
const SUBMITTED = 16

/**
 * A pin as /map/dots has it (D-147): enough for its dot, the filters and the counts, before /map/details names it.
 * `index` is its place in both columns.
 */
export interface MapPoint {
  index: number
  lat: number
  lon: number
  region: S['Region']
  placeId: string
  disciplines: Discipline[]
  kind: S['MusicianKind']
  hasAudio: boolean
  hasTrack: boolean
  /** Born in independent Ukraine (D-156). */
  independenceBorn: boolean
  /** Added by people, a moderated suggestion (D-169). */
  submitted: boolean
}

/** The pins of /map/dots: groups of a place, coordinates ×10⁴ as deltas, disciplines as indexes, flags as bits. */
export function decodeDots(dots: S['MapDots']): MapPoint[] {
  const points: MapPoint[] = []
  let lat = 0
  let lon = 0
  let i = 0
  dots.places.forEach((placeId, g) => {
    const region = dots.regions[g]
    for (let k = 0; k < dots.counts[g]; k++, i++) {
      lat += dots.lat[i]
      lon += dots.lon[i]
      const flags = dots.flags[i]
      points.push({
        index: i,
        lat: lat / 1e4,
        lon: lon / 1e4,
        region,
        placeId,
        disciplines: [...dots.disciplines[i]].map((c) => DISCIPLINES[Number(c)]).filter(Boolean),
        kind: flags & BAND ? 'BAND' : 'PERSON',
        hasAudio: (flags & AUDIO) !== 0,
        hasTrack: (flags & TRACK) !== 0,
        independenceBorn: (flags & INDEPENDENCE) !== 0,
        submitted: (flags & SUBMITTED) !== 0,
      })
    }
  })
  return points
}

/** An avatar of /map/details: an address as it is, or a path from thumbBase with the pin's id for {id}. */
const avatar = (thumb: string, id: string, base: string) =>
  /^(https?:\/\/|\/)/.test(thumb) ? thumb : base + thumb.replaceAll('{id}', id)

/**
 * The pins of /map/pins from the dots and their details: null when the details are of another version (or another
 * count), so they are not the same pins and both have to be asked for again.
 */
export function joinDetails(points: readonly MapPoint[], details: S['MapDetails'], dotsVersion: string): MapPin[] | null {
  if (details.version !== dotsVersion || details.ids.length !== points.length) return null
  return points.map((p) => {
    const id = details.ids[p.index]
    const thumb = details.thumbs[p.index]
    const pin: MapPin = {
      id,
      slug: details.slugs[p.index],
      name: details.names[p.index],
      kind: p.kind,
      lat: p.lat,
      lon: p.lon,
      region: p.region,
      placeId: p.placeId,
      hasAudio: p.hasAudio,
      hasTrack: p.hasTrack,
      disciplines: p.disciplines,
    }
    if (thumb) pin.thumbUrl = avatar(thumb, id, details.thumbBase)
    if (p.independenceBorn) pin.independenceBorn = true
    if (p.submitted) pin.submitted = true
    return pin
  })
}
