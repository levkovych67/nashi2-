import { describe, expect, it } from 'vitest'
import type { components } from '../../api/types.gen'
import { platformOfUrl, socialLinks, workPlatformLinks } from './platforms'

type Musician = components['schemas']['MusicianDetails']
type Link = components['schemas']['Link']

const base = (over: Partial<Musician> = {}) =>
  ({ links: [], youtubeChannelUrl: null, products: [], materials: { clips: [], works: [], videos: [], music: [] }, ...over }) as Pick<
    Musician,
    'links' | 'youtubeChannelUrl' | 'materials' | 'products'
  >

const link = (platform: Link['platform'], group: Link['group'], url: string): Link => ({ platform, group, url })

describe('platformOfUrl', () => {
  it('knows the music and video platforms by their host, subdomains included', () => {
    expect(platformOfUrl('https://open.spotify.com/album/1')).toBe('SPOTIFY')
    expect(platformOfUrl('https://music.apple.com/ua/album/1')).toBe('APPLE_MUSIC')
    expect(platformOfUrl('https://music.youtube.com/channel/x')).toBe('YOUTUBE_MUSIC')
    expect(platformOfUrl('https://www.youtube.com/@x')).toBe('YOUTUBE')
    expect(platformOfUrl('https://youtu.be/x')).toBe('YOUTUBE')
    expect(platformOfUrl('https://www.deezer.com/album/1')).toBe('DEEZER')
    expect(platformOfUrl('https://soundcloud.com/x')).toBe('SOUNDCLOUD')
    expect(platformOfUrl('https://band.bandcamp.com/album/x')).toBe('BANDCAMP')
    expect(platformOfUrl('https://okeanelzy.com/music')).toBeNull()
    expect(platformOfUrl('https://notspotify.com/x')).toBeNull()
  })
})

describe('socialLinks', () => {
  it('keeps the social and reference links in a fixed order, an OTHER page by its host, one per platform', () => {
    const row = socialLinks(
      base({
        links: [
          link('WIKIPEDIA', 'REFERENCE', 'https://uk.wikipedia.org/wiki/X'),
          link('OTHER', 'SOCIAL', 'https://www.discogs.com/artist/1'),
          link('X', 'SOCIAL', 'https://x.com/a'),
          link('INSTAGRAM', 'SOCIAL', 'https://instagram.com/a'),
          link('INSTAGRAM', 'SOCIAL', 'https://instagram.com/b'),
          link('SPOTIFY', 'MUSIC', 'https://open.spotify.com/artist/1'),
          link('YOUTUBE', 'VIDEO', 'https://youtube.com/@a'),
        ],
      }),
    )
    expect(row).toEqual([
      { platform: 'INSTAGRAM', url: 'https://instagram.com/a' },
      { platform: 'X', url: 'https://x.com/a' },
      { platform: 'WIKIPEDIA', url: 'https://uk.wikipedia.org/wiki/X' },
      { platform: 'OTHER', url: 'https://www.discogs.com/artist/1', host: 'discogs.com' },
    ])
  })

  it('drops unsafe addresses and is empty without links', () => {
    expect(socialLinks(base({ links: [link('OTHER', 'SOCIAL', 'javascript:alert(1)'), link('TELEGRAM', 'SOCIAL', 'data:text/html,x')] }))).toEqual([])
    expect(socialLinks(base())).toEqual([])
  })
})

describe('workPlatformLinks', () => {
  it('one icon per platform from the links, the channel, the players, the products and the works; the artist link wins', () => {
    const row = workPlatformLinks(
      base({
        links: [link('SPOTIFY', 'MUSIC', 'https://open.spotify.com/artist/1'), link('OTHER', 'MUSIC', 'https://music.youtube.com/channel/a')],
        youtubeChannelUrl: 'https://www.youtube.com/channel/a',
        materials: {
          clips: [],
          videos: [],
          music: [
            { provider: 'SPOTIFY', kind: 'ALBUM', externalId: 'x', title: null, url: 'https://open.spotify.com/album/2' },
            { provider: 'BANDCAMP', kind: 'ALBUM', externalId: '1', title: null, url: 'https://a.bandcamp.com/album/b' },
          ],
          works: [{ title: 'Земля', type: 'ALBUM', url: 'https://www.deezer.com/album/3' }],
        },
        products: [
          { title: 'Квитки', kind: 'TICKETS', year: null, url: 'https://okeanelzy.com/tour' },
          { title: 'Земля', kind: 'RELEASE', year: 2013, url: 'https://music.apple.com/album/4' },
        ],
      }),
    )
    expect(row).toEqual([
      { platform: 'SPOTIFY', url: 'https://open.spotify.com/artist/1' },
      { platform: 'APPLE_MUSIC', url: 'https://music.apple.com/album/4' },
      { platform: 'YOUTUBE_MUSIC', url: 'https://music.youtube.com/channel/a' },
      { platform: 'DEEZER', url: 'https://www.deezer.com/album/3' },
      { platform: 'BANDCAMP', url: 'https://a.bandcamp.com/album/b' },
      { platform: 'YOUTUBE', url: 'https://www.youtube.com/channel/a' },
    ])
  })

  it('is empty when the artist has nothing on a platform', () => {
    expect(workPlatformLinks(base({ links: [link('INSTAGRAM', 'SOCIAL', 'https://instagram.com/a')] }))).toEqual([])
  })
})
