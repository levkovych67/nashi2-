import type { components } from '../../api/types.gen'
import { musicEmbedSrc } from '../musician/embeds'

type MapPin = components['schemas']['MapPin']
type MusicEmbed = components['schemas']['MusicEmbed']

/** The random music does not come back to any of the last this many musicians while there are others (D-98). */
export const RECENT_LIMIT = 5

/**
 * The next musician of the random music: one of `pins` (the pins matching the filters) that has a Deezer track, not one
 * of the `recent` few. With fewer musicians than that it only avoids the last one; a pool of one plays it again.
 * `rng` returns [0, 1) like Math.random. Null when no pin has a track.
 */
export function pickRandom(pins: readonly MapPin[], recent: readonly string[], rng: () => number): MapPin | null {
  const pool = pins.filter((p) => p.hasTrack)
  if (pool.length === 0) return null
  const last = recent.slice(-RECENT_LIMIT)
  let fresh = pool.filter((p) => !last.includes(p.id))
  if (fresh.length === 0) fresh = pool.length > 1 ? pool.filter((p) => p.id !== recent.at(-1)) : pool
  return fresh[Math.min(fresh.length - 1, Math.floor(rng() * fresh.length))]
}

/** `recent` with `id` added at the end, the last RECENT_LIMIT kept. */
export function remember(recent: readonly string[], id: string): string[] {
  return [...recent.filter((r) => r !== id), id].slice(-RECENT_LIMIT)
}

/** A random Deezer track of the profile's music that the official widget can play; null when there is none. */
export function pickTrack(music: readonly MusicEmbed[], rng: () => number): MusicEmbed | null {
  const tracks = music.filter((m) => m.provider === 'DEEZER' && m.kind === 'TRACK' && musicEmbedSrc(m) !== null)
  if (tracks.length === 0) return null
  return tracks[Math.min(tracks.length - 1, Math.floor(rng() * tracks.length))]
}
