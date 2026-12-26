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
  sort?: 'NAME' | 'LIKES' | 'RECENT' | 'RELEVANCE'
  page?: number
  size?: number
}

/**
 * The two parts of the map's pins (D-154): the musicians, asked for first, and every other artist, in the background
 * after them. Disjoint, together all the pins; each part has its own /map/dots and /map/details.
 */
export type MapPart = 'music' | 'rest'
const PART_QUERY: Record<MapPart, Record<string, string>> = { music: { discipline: 'MUSIC' }, rest: { withoutDiscipline: 'MUSIC' } }

/** /map/dots of a part (D-147, D-154): its pins' dots; the map decodes them with core/map/mapData. */
export const mapDotsQuery = (part: MapPart) => ({
  queryKey: ['map', 'dots', part],
  queryFn: () => apiFetch<S['MapDots']>('/map/dots', { query: PART_QUERY[part] }),
  staleTime: STALE_MAP,
})

/** /map/details of a part (D-147, D-154): names, addresses and avatars of the same pins, asked for after its dots. */
export const mapDetailsQuery = (part: MapPart) => ({
  queryKey: ['map', 'details', part],
  queryFn: () => apiFetch<S['MapDetails']>('/map/details', { query: PART_QUERY[part] }),
  staleTime: STALE_MAP,
})

export const useMapRegions = () =>
  useQuery({ queryKey: ['map', 'regions'], queryFn: () => apiFetch<S['RegionStat'][]>('/map/regions'), staleTime: STALE_MAP })

export const useMapPlaces = () =>
  useQuery({ queryKey: ['map', 'places'], queryFn: () => apiFetch<S['PlaceStat'][]>('/map/places'), staleTime: STALE_MAP })

export const useFilters = () =>
  useQuery({ queryKey: ['filters'], queryFn: () => apiFetch<S['FilterDefinition'][]>('/filters'), staleTime: STALE })

export const usePublicConfig = () =>
  useQuery({ queryKey: ['config'], queryFn: () => apiFetch<S['PublicConfig']>('/config/public'), staleTime: STALE })

export const useMusicians = (params: MusiciansParams, enabled = true) =>
  useQuery({
    queryKey: ['musicians', 'list', params],
    queryFn: () => apiFetch<S['MusicianPage']>('/musicians', { query: { ...params } }),
    staleTime: STALE,
    enabled,
  })

/** The newest musicians on the map for «Останні» (D-79): ten, sort=RECENT. */
export const RECENT_MUSICIANS: MusiciansParams = { sort: 'RECENT', size: 10 }

export const useRecentMusicians = () => useMusicians(RECENT_MUSICIANS)

/** How many names the search asks for (D-175): the list under the field shows them all, and says when there are more. */
export const SEARCH_SIZE = 20

/**
 * The search by name over the map (D-175): the names with every word of `q` (already normalized, core/search), the most
 * relevant first. Off under two characters, as the API refuses them. A list query, so a found artist's profile window
 * has its name and photo at once (listedMusician).
 */
export const useMusicianSearch = (q: string) =>
  useMusicians({ q, sort: 'RELEVANCE', size: SEARCH_SIZE }, q.length >= 2)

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
