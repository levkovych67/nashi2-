import { useQuery, type QueryClient } from '@tanstack/react-query'
import { apiFetch } from './client'
import type { components } from './types.gen'

type S = components['schemas']

const MIN = 60_000
const STALE = 5 * MIN
const STALE_MAP = 10 * MIN

export interface MusiciansParams {
  region?: string[]
  discipline?: string[]
  q?: string
  sort?: 'NAME' | 'LIKES' | 'RECENT'
  page?: number
  size?: number
}

/** /map/dots (D-147): every pin's dot at start; the map decodes it with core/map/mapData. */
export const mapDotsQuery = {
  queryKey: ['map', 'dots'],
  queryFn: () => apiFetch<S['MapDots']>('/map/dots'),
  staleTime: STALE_MAP,
}

/** /map/details (D-147): names, addresses and avatars of the same pins, asked for once the dots are there. */
export const mapDetailsQuery = {
  queryKey: ['map', 'details'],
  queryFn: () => apiFetch<S['MapDetails']>('/map/details'),
  staleTime: STALE_MAP,
}

export const useMapRegions = () =>
  useQuery({ queryKey: ['map', 'regions'], queryFn: () => apiFetch<S['RegionStat'][]>('/map/regions'), staleTime: STALE_MAP })

export const useMapPlaces = () =>
  useQuery({ queryKey: ['map', 'places'], queryFn: () => apiFetch<S['PlaceStat'][]>('/map/places'), staleTime: STALE_MAP })

export const useFilters = () =>
  useQuery({ queryKey: ['filters'], queryFn: () => apiFetch<S['FilterDefinition'][]>('/filters'), staleTime: STALE })

export const usePublicConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => apiFetch<S['PublicConfig']>('/config/public'), staleTime: STALE })

export const useMusicians = (params: MusiciansParams) =>
  useQuery({
    queryKey: ['musicians', 'list', params],
    queryFn: () => apiFetch<S['MusicianPage']>('/musicians', { query: { ...params } }),
    staleTime: STALE,
  })

/** The newest musicians on the map for «Останні» (D-79): ten, sort=RECENT. */
export const RECENT_MUSICIANS: MusiciansParams = { sort: 'RECENT', size: 10 }

export const useRecentMusicians = () => useMusicians(RECENT_MUSICIANS)

/** A musician already in a loaded list (e.g. «Останні»): the profile window shows it while the details load. */
export function listedMusician(client: QueryClient, slug: string): S['MusicianListItem'] | undefined {
  for (const [, page] of client.getQueriesData<S['MusicianPage']>({ queryKey: ['musicians', 'list'] })) {
    const hit = page?.items.find((m) => m.slug === slug)
    if (hit) return hit
  }
  return undefined
}

/** The details of a musician: the profile's query, also fetched by the map's random music (one cache entry for both). */
export const musicianQuery = (slug: string) => ({
  queryKey: ['musicians', 'detail', slug],
  queryFn: () => apiFetch<S['MusicianDetails']>(`/musicians/${encodeURIComponent(slug)}`),
  staleTime: STALE,
})

export const useMusician = (slug: string) => useQuery(musicianQuery(slug))

export const usePlaceSearch = (q: string, region?: string) =>
  useQuery({
    queryKey: ['places', 'search', q, region],
    queryFn: () => apiFetch<S['PlaceSuggestion'][]>('/places/search', { query: { q, region } }),
    enabled: q.trim().length >= 2,
    staleTime: STALE,
  })
