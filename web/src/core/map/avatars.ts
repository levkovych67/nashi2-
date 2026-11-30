import type { components } from '../../api/types.gen'
import type { BBox } from './aggregation'
import { fnv1a } from './hash'
import { latOfY, lonOfX, mercatorX, mercatorY, TILE_SIZE } from './mercator'

type MapPin = components['schemas']['MapPin']

export interface AvatarOptions {
  /** The least distance between the centres of two avatars, px: the pin's diameter and a little air. */
  footprintPx: number
  /** Pins this far past the bbox are placed too, so a pin at the edge does not flicker in and out on a small pan. */
  marginPx?: number
  /** Always avatars and placed first, whatever is near them: the selected pin, the playing one. Empty values are skipped. */
  always?: ReadonlyArray<string | null | undefined>
  /** Safety cap on the DOM markers. */
  max?: number
}

/** The bbox grown by `px` screen pixels at `zoom` on every side. */
export function expandBBox([west, south, east, north]: BBox, px: number, zoom: number): BBox {
  const d = px / (TILE_SIZE * 2 ** zoom)
  return [lonOfX(mercatorX(west) - d), latOfY(mercatorY(south) + d), lonOfX(mercatorX(east) + d), latOfY(mercatorY(north) - d)]
}

interface Candidate { pin: MapPin; x: number; y: number; rank: number; hash: number }

/**
 * Which pins are avatars at `zoom` (D-106): a pin with a dot under it stays a dot unless there is room for its avatar.
 * The pins are projected to world pixels (Web Mercator, 512 px tiles) and taken in priority order: `always` first, then
 * pins with a photo, then pins with a track, then by a stable hash of the id (never the order they came in). A pin
 * becomes an avatar when no avatar already kept is within the footprint of it; a spatial hash grid with cells of the
 * footprint keeps that to the nine cells around. Returns the avatars, in that order; the rest of the pins stay dots.
 */
export function placeAvatars(pins: readonly MapPin[], bbox: BBox, zoom: number, opts: AvatarOptions): MapPin[] {
  const { footprintPx: footprint, marginPx = 0, max = Infinity } = opts
  const always = (opts.always ?? []).filter((id): id is string => Boolean(id))
  const world = TILE_SIZE * 2 ** zoom
  const [west, south, east, north] = expandBBox(bbox, marginPx, zoom)

  const candidates: Candidate[] = []
  for (const pin of pins) {
    if (pin.lon < west || pin.lon > east || pin.lat < south || pin.lat > north) continue
    const forced = always.indexOf(pin.id)
    const rank = forced >= 0 ? forced - always.length : pin.thumbUrl ? 0 : pin.hasTrack ? 1 : 2
    candidates.push({ pin, x: mercatorX(pin.lon) * world, y: mercatorY(pin.lat) * world, rank, hash: fnv1a(pin.id) })
  }
  candidates.sort((a, b) => a.rank - b.rank || a.hash - b.hash || (a.pin.id < b.pin.id ? -1 : 1))

  const grid = new Map<string, Candidate[]>()
  const cell = (x: number, y: number) => `${Math.floor(x / footprint)}:${Math.floor(y / footprint)}`
  const crowded = (c: Candidate) => {
    const cx = Math.floor(c.x / footprint)
    const cy = Math.floor(c.y / footprint)
    for (let i = cx - 1; i <= cx + 1; i++)
      for (let j = cy - 1; j <= cy + 1; j++)
        for (const k of grid.get(`${i}:${j}`) ?? []) if (Math.hypot(k.x - c.x, k.y - c.y) < footprint) return true
    return false
  }

  const kept: MapPin[] = []
  for (const c of candidates) {
    if (kept.length >= max) break
    if (c.rank >= 0 && crowded(c)) continue
    kept.push(c.pin)
    const key = cell(c.x, c.y)
    grid.set(key, [...(grid.get(key) ?? []), c])
  }
  return kept
}
