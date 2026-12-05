import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { ApiProblem } from '../../api/client'
import { mapDetailsQuery, mapDotsQuery, type MapPart } from '../../api/queries'
import type { components } from '../../api/types.gen'
import { decodeDots, joinDetails, type MapPoint } from './mapData'

type MapPin = components['schemas']['MapPin']

/** One part of the pins (D-154): its dots, then its details, joined; both asked for again when their versions differ. */
function useMapPart(part: MapPart, enabled: boolean) {
  const dotsQuery = useQuery({ ...mapDotsQuery(part), enabled })
  const dots = dotsQuery.data
  const detailsQuery = useQuery({ ...mapDetailsQuery(part), enabled: enabled && dots !== undefined })
  const details = detailsQuery.data
  const points = useMemo(() => (dots ? decodeDots(dots) : undefined), [dots])
  const joined = useMemo(() => (points && dots && details ? joinDetails(points, details, dots.version) : undefined), [points, dots, details])

  const client = useQueryClient()
  useEffect(() => {
    if (joined !== null) return
    void client.refetchQueries({ queryKey: mapDotsQuery(part).queryKey })
    void client.refetchQueries({ queryKey: mapDetailsQuery(part).queryKey })
  }, [joined, client, part])

  return {
    version: dots?.version,
    points,
    pins: joined ?? undefined,
    isPending: dotsQuery.isPending,
    error: ((dotsQuery.error ?? detailsQuery.error) as ApiProblem | null) ?? null,
  }
}

/**
 * The rest of the artists are wanted at once, not only after the musicians: the address chooses a discipline other
 * than music, or opens a musician (who may be a painter) by ?musician=.
 */
export function restWantedNow(params: URLSearchParams): boolean {
  if (params.has('musician')) return true
  const chosen = params.get('discipline')
  return chosen !== null && chosen.split(',').some((d) => d !== '' && d !== 'MUSIC')
}

/**
 * The map's pins in two parts (D-154) and two steps each (D-147). The musicians come first — the map opens on them
 * (MUSIC is the first selection) — and every other artist is asked for in the background as soon as they are there,
 * so choosing another type is instant; an address that asks for other types (or ?musician=) asks for both at once.
 * `points`: the dots of the parts that have come (the dots, the filters, the counts); `pins`: their named pins once
 * their details have come too (avatars, previews, the random music), the musicians first. Parts of different versions
 * are not the same map: both are asked for again.
 */
export function useMapData(): {
  points: MapPoint[] | undefined
  pins: MapPin[] | undefined
  /** The dots the map needs first are still on their way: the map has nothing of them yet. */
  isPending: boolean
  error: ApiProblem | null
} {
  const [params] = useSearchParams()
  const urgent = restWantedNow(params)
  const music = useMapPart('music', true)
  const rest = useMapPart('rest', urgent || music.points !== undefined)

  const client = useQueryClient()
  const mismatch = music.version !== undefined && rest.version !== undefined && music.version !== rest.version
  useEffect(() => {
    if (!mismatch) return
    void client.refetchQueries({ queryKey: ['map', 'dots'] })
    void client.refetchQueries({ queryKey: ['map', 'details'] })
  }, [mismatch, client])

  const restPoints = mismatch ? undefined : rest.points
  const restPins = mismatch ? undefined : rest.pins
  const points = useMemo(() => {
    if (!music.points) return undefined
    if (!restPoints) return music.points
    // one list, each dot its own index (the index of its part is only for joining its details)
    const offset = music.points.length
    return [...music.points, ...restPoints.map((p) => ({ ...p, index: p.index + offset }))]
  }, [music.points, restPoints])
  const pins = useMemo(() => (music.pins ? (restPins ? [...music.pins, ...restPins] : music.pins) : undefined), [music.pins, restPins])

  return {
    points,
    pins,
    isPending: music.isPending || (urgent && rest.isPending),
    error: music.error ?? rest.error,
  }
}
