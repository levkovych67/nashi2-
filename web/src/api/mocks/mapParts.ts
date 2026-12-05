import type { components } from '../types.gen'
import { DISCIPLINES } from '../../core/map/mapData'

type S = components['schemas']

/**
 * The part of /map/dots and /map/details that the backend gives for `?discipline=` / `?withoutDiscipline=` (D-154): the
 * pins that have (or have not) the discipline, in the same order, encoded by themselves (groups of their places only,
 * coordinate deltas from the previous kept pin, the first from 0). Without either: the columns as they are.
 */
export function mapPart(dots: S['MapDots'], details: S['MapDetails'], params: URLSearchParams): { dots: S['MapDots']; details: S['MapDetails'] } {
  const code = (name: string) => {
    const value = params.get(name)
    const i = value === null ? -1 : DISCIPLINES.indexOf(value as S['Discipline'])
    return i < 0 ? null : String(i)
  }
  const withCode = code('discipline')
  const withoutCode = code('withoutDiscipline')
  if (withCode === null && withoutCode === null) return { dots, details }
  const keep = (codes: string) => (withCode === null || codes.includes(withCode)) && (withoutCode === null || !codes.includes(withoutCode))
  const outDots: S['MapDots'] = { version: dots.version, places: [], regions: [], counts: [], lat: [], lon: [], disciplines: [], flags: [] }
  const outDetails: S['MapDetails'] = { version: details.version, thumbBase: details.thumbBase, ids: [], slugs: [], names: [], thumbs: [] }
  let i = 0
  let lat = 0
  let lon = 0
  let keptLat = 0
  let keptLon = 0
  dots.places.forEach((placeId, g) => {
    let count = 0
    for (let k = 0; k < dots.counts[g]; k++, i++) {
      lat += dots.lat[i]
      lon += dots.lon[i]
      if (!keep(dots.disciplines[i])) continue
      outDots.lat.push(lat - keptLat)
      outDots.lon.push(lon - keptLon)
      keptLat = lat
      keptLon = lon
      outDots.disciplines.push(dots.disciplines[i])
      outDots.flags.push(dots.flags[i])
      outDetails.ids.push(details.ids[i])
      outDetails.slugs.push(details.slugs[i])
      outDetails.names.push(details.names[i])
      outDetails.thumbs.push(details.thumbs[i])
      count++
    }
    if (count > 0) {
      outDots.places.push(placeId)
      outDots.regions.push(dots.regions[g])
      outDots.counts.push(count)
    }
  })
  return { dots: outDots, details: outDetails }
}
