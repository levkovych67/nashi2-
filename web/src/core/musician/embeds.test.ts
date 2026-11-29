import { describe, expect, it } from 'vitest'
import type { components } from '../../api/types.gen'
import { musicEmbedHeight, musicEmbedSrc } from './embeds'

type E = components['schemas']['MusicEmbed']
const e = (provider: E['provider'], kind: E['kind'], externalId: string): E => ({ provider, kind, externalId, title: null, url: 'https://example.com/' })
const SP = '6NTzEgUmN1PIBIYEHhf1kS'

describe('musicEmbedSrc', () => {
  it.each([
    [e('SPOTIFY', 'ARTIST', SP), `https://open.spotify.com/embed/artist/${SP}`],
    [e('SPOTIFY', 'ALBUM', SP), `https://open.spotify.com/embed/album/${SP}`],
    [e('SPOTIFY', 'TRACK', SP), `https://open.spotify.com/embed/track/${SP}`],
    [e('SPOTIFY', 'PLAYLIST', SP), `https://open.spotify.com/embed/playlist/${SP}`],
    [e('DEEZER', 'ARTIST', '796042'), 'https://widget.deezer.com/widget/auto/artist/796042/top_tracks'],
    [e('DEEZER', 'PLAYLIST', '1'), 'https://widget.deezer.com/widget/auto/playlist/1'],
    [e('APPLE_MUSIC', 'ALBUM', '1033595614'), 'https://embed.music.apple.com/ua/album/1033595614'],
    [e('APPLE_MUSIC', 'TRACK', '1033595614:1033596607'), 'https://embed.music.apple.com/ua/album/1033595614?i=1033596607'],
    [e('APPLE_MUSIC', 'PLAYLIST', 'pl.u-abc-12'), 'https://embed.music.apple.com/ua/playlist/pl.u-abc-12'],
    [e('SOUNDCLOUD', 'ARTIST', 'okean-elzy'), 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fokean-elzy&auto_play=false&visual=false'],
    [e('SOUNDCLOUD', 'TRACK', 'okean-elzy/zemlia'), 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fokean-elzy%2Fzemlia&auto_play=false&visual=false'],
    [e('SOUNDCLOUD', 'PLAYLIST', 'okean-elzy/sets/live'), 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fokean-elzy%2Fsets%2Flive&auto_play=false&visual=false'],
    [e('BANDCAMP', 'ALBUM', '123'), 'https://bandcamp.com/EmbeddedPlayer/album=123/size=large/tracklist=false/transparent=true/'],
    [e('BANDCAMP', 'TRACK', '456'), 'https://bandcamp.com/EmbeddedPlayer/track=456/size=large/tracklist=false/transparent=true/'],
  ])('builds the whitelisted src for %o', (embed, src) => {
    expect(musicEmbedSrc(embed)).toBe(src)
  })

  it.each([
    e('SPOTIFY', 'TRACK', 'javascript:alert(1)'),
    e('SPOTIFY', 'TRACK', '../../etc/passwd'),
    e('SPOTIFY', 'TRACK', SP.slice(1)),
    e('SPOTIFY', 'TRACK', `${SP}a`),
    e('DEEZER', 'TRACK', '12a'),
    e('DEEZER', 'TRACK', '1234567890123'),
    e('APPLE_MUSIC', 'ARTIST', '362306254'),
    e('APPLE_MUSIC', 'TRACK', '123'),
    e('APPLE_MUSIC', 'PLAYLIST', 'u-abc'),
    e('SOUNDCLOUD', 'ALBUM', 'okean-elzy'),
    e('SOUNDCLOUD', 'ARTIST', 'Okean Elzy'),
    e('SOUNDCLOUD', 'TRACK', '../x/y'),
    e('SOUNDCLOUD', 'TRACK', 'a/sets/b'),
    e('BANDCAMP', 'ARTIST', '123'),
    e('BANDCAMP', 'PLAYLIST', '123'),
    e('BANDCAMP', 'ALBUM', '1/2'),
  ])('rejects %o', (embed) => {
    expect(musicEmbedSrc(embed)).toBeNull()
  })
})

describe('musicEmbedHeight', () => {
  it('uses compact heights for tracks and tall ones otherwise', () => {
    expect(musicEmbedHeight(e('SPOTIFY', 'TRACK', SP))).toBe(152)
    expect(musicEmbedHeight(e('DEEZER', 'TRACK', '1'))).toBe(150)
    expect(musicEmbedHeight(e('APPLE_MUSIC', 'TRACK', '1:2'))).toBe(175)
    expect(musicEmbedHeight(e('SOUNDCLOUD', 'TRACK', 'a/b'))).toBe(166)
    expect(musicEmbedHeight(e('BANDCAMP', 'TRACK', '1'))).toBe(120)
    expect(musicEmbedHeight(e('SPOTIFY', 'ALBUM', SP))).toBe(352)
    expect(musicEmbedHeight(e('DEEZER', 'ARTIST', '1'))).toBe(300)
    expect(musicEmbedHeight(e('APPLE_MUSIC', 'ALBUM', '1'))).toBe(450)
    expect(musicEmbedHeight(e('SOUNDCLOUD', 'ARTIST', 'a'))).toBe(450)
    expect(musicEmbedHeight(e('BANDCAMP', 'ALBUM', '1'))).toBe(120)
  })
})
