import type { components } from '../../api/types.gen'
import { isSafeHttpUrl } from './view'

type Musician = components['schemas']['MusicianDetails']
type Link = components['schemas']['Link']
export type LinkPlatform = components['schemas']['LinkPlatform']

/** One icon of the profile's icon rows (D-170): a platform and the page of the artist there. */
export interface PlatformLink {
  platform: LinkPlatform
  url: string
  /** The host of an OTHER link ("discogs.com"): its name, since it has no platform of its own. */
  host?: string
}

/** The platforms where the works are, in the order of the platform row. */
export const WORK_PLATFORMS: readonly LinkPlatform[] = ['SPOTIFY', 'APPLE_MUSIC', 'YOUTUBE_MUSIC', 'DEEZER', 'SOUNDCLOUD', 'BANDCAMP', 'YOUTUBE']

/** Social networks and the artist's own and reference pages, in the order of the social row. */
export const SOCIAL_PLATFORMS: readonly LinkPlatform[] = ['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'TELEGRAM', 'X', 'WEBSITE', 'WIKIPEDIA']

export const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** The platform an address belongs to by its host, for the addresses that come without one (a release, a work). */
export function platformOfUrl(url: string): LinkPlatform | null {
  const host = hostOf(url).toLowerCase()
  const is = (domain: string) => host === domain || host.endsWith(`.${domain}`)
  if (is('spotify.com')) return 'SPOTIFY'
  if (is('music.apple.com') || is('itunes.apple.com')) return 'APPLE_MUSIC'
  if (is('music.youtube.com')) return 'YOUTUBE_MUSIC'
  if (is('youtube.com') || is('youtu.be')) return 'YOUTUBE'
  if (is('deezer.com')) return 'DEEZER'
  if (is('soundcloud.com')) return 'SOUNDCLOUD'
  if (is('bandcamp.com')) return 'BANDCAMP'
  return null
}

const platformOf = (l: Link): LinkPlatform => (l.platform === 'OTHER' ? (platformOfUrl(l.url) ?? 'OTHER') : l.platform)

/** One icon per platform (an OTHER link per host), the first address of it winning, in the row's order. */
function row(candidates: PlatformLink[], order: readonly LinkPlatform[]): PlatformLink[] {
  const seen = new Map<string, PlatformLink>()
  for (const c of candidates) {
    if (!isSafeHttpUrl(c.url)) continue
    const key = c.platform === 'OTHER' ? `OTHER:${c.host}` : c.platform
    if (!seen.has(key)) seen.set(key, c)
  }
  const rank = (p: PlatformLink) => (p.platform === 'OTHER' ? order.length : order.indexOf(p.platform))
  return [...seen.values()].sort((a, b) => rank(a) - rank(b))
}

const fromLink = (l: Link): PlatformLink => {
  const platform = platformOf(l)
  return platform === 'OTHER' ? { platform, url: l.url, host: hostOf(l.url) } : { platform, url: l.url }
}

/** Is the link one of the works (a music or video platform), else social or reference? */
const isWorkLink = (l: Link) => {
  const p = platformOf(l)
  return WORK_PLATFORMS.includes(p) || (p === 'OTHER' && (l.group === 'MUSIC' || l.group === 'VIDEO'))
}

/** The social row: social networks, the artist's website, Wikipedia and other pages about the artist. */
export function socialLinks(m: Pick<Musician, 'links'>): PlatformLink[] {
  return row(m.links.filter((l) => !isWorkLink(l)).map(fromLink), SOCIAL_PLATFORMS)
}

/**
 * The platform row: where the works are. The artist's links to music and video platforms first, then the YouTube
 * channel, then the platforms of the releases (music players), products and works, known by their address.
 */
export function workPlatformLinks(m: Pick<Musician, 'links' | 'youtubeChannelUrl' | 'materials' | 'products'>): PlatformLink[] {
  const byUrl = (url: string | null | undefined): PlatformLink[] => {
    const platform = url ? platformOfUrl(url) : null
    return url && platform ? [{ platform, url }] : []
  }
  return row(
    [
      ...m.links.filter(isWorkLink).map(fromLink),
      ...byUrl(m.youtubeChannelUrl),
      ...m.materials.music.map((e) => ({ platform: e.provider, url: e.url })),
      ...m.products.flatMap((p) => byUrl(p.url)),
      ...m.materials.works.flatMap((w) => byUrl(w.url)),
    ],
    WORK_PLATFORMS,
  )
}
