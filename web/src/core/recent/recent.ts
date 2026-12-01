import type { UpdateEntry, UpdateKind } from '../../content/updates'
import type { components } from '../../api/types.gen'

type MusicianListItem = components['schemas']['MusicianListItem']

export type RecentKind = UpdateKind | 'MUSICIAN'

/** One row of «Останні»: a curated entry or a musician new on the map. */
export interface RecentRow {
  /** `u:<entry id>` or `m:<slug>`, unique across both sources. */
  id: string
  kind: RecentKind
  /** Epoch ms of the row; null for a musician the API sent without publishedAt. */
  time: number | null
  title: string
  /** Curated rows: the entry text. */
  text?: string
  /** Curated rows: where the row leads. */
  href?: string
  /** Musician rows: what opens the profile window and makes the subtitle. */
  musician?: Pick<MusicianListItem, 'slug' | 'kind' | 'placeName'> & { disciplines?: MusicianListItem['disciplines'] }
}

/** Curated entries older than this many days leave the panel (D-80). */
export const RECENT_DAYS = 90
/** Rows of the panel at most (D-80). */
export const RECENT_MAX = 20
/** localStorage key with the ISO time the panel was last opened. */
export const SEEN_KEY = 'nashi.recent.seenAt'

/** 'YYYY-MM-DD' → local midnight of that day; NaN for anything else. */
export function dayTime(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() : Number.NaN
}

const isoTime = (iso: string | undefined): number | null => {
  if (!iso) return null
  const time = Date.parse(iso)
  return Number.isFinite(time) ? time : null
}

/**
 * The rows of «Останні»: the curated entries of the last `days` days and the newest musicians, newest first, at most
 * `max` rows. Musicians without publishedAt (an older API) are kept, after every dated row and in the API's order
 * (sort=RECENT already puts the newest first): they still are the newest on the map, there is just no day to show. On
 * the same time a curated entry goes first; equal entries keep their order in updates.ts.
 */
export function mergeRecent(
  updates: readonly UpdateEntry[],
  musicians: readonly MusicianListItem[],
  now: number,
  { days = RECENT_DAYS, max = RECENT_MAX }: { days?: number; max?: number } = {},
): RecentRow[] {
  // calendar days, not 24-hour blocks: a DST change in the window must not drop the first day
  const today = new Date(now)
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days).getTime()
  const curated: RecentRow[] = updates
    .map((u) => ({ id: `u:${u.id}`, kind: u.kind, time: dayTime(u.date), title: u.title, text: u.text, href: u.href }))
    .filter((row) => Number.isFinite(row.time) && row.time >= since)
  const fresh: RecentRow[] = musicians.map((m) => ({
    id: `m:${m.slug}`,
    kind: 'MUSICIAN',
    time: isoTime(m.publishedAt),
    title: m.name,
    musician: { slug: m.slug, kind: m.kind, placeName: m.placeName, disciplines: m.disciplines },
  }))
  const dated = [...curated, ...fresh.filter((row) => row.time !== null)]
  // Array.prototype.sort is stable: ties keep curated-before-musicians and the order within each source
  dated.sort((a, b) => b.time! - a.time!)
  return [...dated, ...fresh.filter((row) => row.time === null)].slice(0, max)
}

/** Whether a row is newer than the last opening of the panel (`seenAt`, ISO); no seenAt means everything is new. */
export function isUnread(row: RecentRow, seenAt: string | null): boolean {
  if (row.time === null) return false
  const seen = isoTime(seenAt ?? undefined)
  return seen === null || row.time > seen
}

export const hasUnread = (rows: readonly RecentRow[], seenAt: string | null) => rows.some((row) => isUnread(row, seenAt))

/**
 * The time to remember on opening: now, or the newest row when that is later (a server clock ahead of the device's),
 * so that every row shown counts as read.
 */
export function seenTime(rows: readonly RecentRow[], now: number): string {
  return new Date(Math.max(now, ...rows.map((row) => row.time ?? 0))).toISOString()
}

/** The stored seenAt; null when there is none or storage is blocked. */
export function readSeenAt(storage?: Pick<Storage, 'getItem'>): string | null {
  try {
    // inside the try: merely reading window.localStorage throws where site data is blocked
    return (storage ?? globalThis.localStorage)?.getItem(SEEN_KEY) ?? null
  } catch {
    return null
  }
}

/** Stores seenAt; a blocked storage keeps it for this page only (the caller's state). */
export function writeSeenAt(iso: string, storage?: Pick<Storage, 'setItem'>): void {
  try {
    ;(storage ?? globalThis.localStorage)?.setItem(SEEN_KEY, iso)
  } catch {
    // private mode or blocked storage: the dot comes back on the next visit
  }
}

const DAY = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long' })
const DAY_YEAR = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'long', year: 'numeric' })

/** The day of a row as the panel shows it: «30 листопада»; another year adds it, «2 грудня 2025 р.». */
export function formatDay(time: number, now: number): string {
  return (new Date(time).getFullYear() === new Date(now).getFullYear() ? DAY : DAY_YEAR).format(time)
}
