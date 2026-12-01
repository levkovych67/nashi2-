import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo } from 'react'
import type { ApiProblem } from '../../api/client'
import { mapDetailsQuery, mapDotsQuery } from '../../api/queries'
import type { components } from '../../api/types.gen'
import { decodeDots, joinDetails, type MapPoint } from './mapData'

type MapPin = components['schemas']['MapPin']

/**
 * The map's pins in two steps (D-147): `points` as soon as /map/dots has come (the dots, the filters, the counts),
 * `pins` once /map/details has too (avatars, previews, the random music), the same pins in the same order. Details of
 * another version than the dots are not the same pins: both are asked for again.
 */
export function useMapData(): {
  points: MapPoint[] | undefined
  pins: MapPin[] | undefined
  /** The dots are still on their way: the map has nothing of the pins yet. */
  isPending: boolean
  error: ApiProblem | null
} {
  const dotsQuery = useQuery(mapDotsQuery)
  const dots = dotsQuery.data
  const detailsQuery = useQuery({ ...mapDetailsQuery, enabled: dots !== undefined })
  const details = detailsQuery.data
  const points = useMemo(() => (dots ? decodeDots(dots) : undefined), [dots])
  const joined = useMemo(() => (points && dots && details ? joinDetails(points, details, dots.version) : undefined), [points, dots, details])

  const client = useQueryClient()
  useEffect(() => {
    if (joined !== null) return
    void client.refetchQueries({ queryKey: mapDotsQuery.queryKey })
    void client.refetchQueries({ queryKey: mapDetailsQuery.queryKey })
  }, [joined, client])

  return {
    points,
    pins: joined ?? undefined,
    isPending: dotsQuery.isPending,
    error: ((dotsQuery.error ?? detailsQuery.error) as ApiProblem | null) ?? null,
  }
}
