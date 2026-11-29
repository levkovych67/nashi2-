import type { components } from '../../api/types.gen'

type MusicEmbed = components['schemas']['MusicEmbed']

/** Same rules as the backend's MusicEmbedIds: provider + kind decide the id format. */
const SPOTIFY = /^[A-Za-z0-9]{22}$/
const NUMERIC = /^\d{1,12}$/
const APPLE_TRACK = /^(\d{1,12}):(\d{1,12})$/
const APPLE_PLAYLIST = /^pl\.[A-Za-z0-9-]{1,64}$/
const SC_ARTIST = /^[a-z0-9_-]{1,64}$/
const SC_TRACK = /^[a-z0-9_-]{1,64}\/[a-z0-9_-]{1,128}$/
const SC_PLAYLIST = /^[a-z0-9_-]{1,64}\/sets\/[a-z0-9_-]{1,128}$/

/** The address of the official player for an embed, or null when the pair or the id is not on the whitelist. */
export function musicEmbedSrc(e: MusicEmbed): string | null {
  const { provider, kind, externalId: id } = e
  const k = kind.toLowerCase()
  switch (provider) {
    case 'SPOTIFY':
      return SPOTIFY.test(id) ? `https://open.spotify.com/embed/${k}/${id}` : null
    case 'DEEZER':
      if (!NUMERIC.test(id)) return null
      // The bare artist widget is empty; top_tracks makes it play the artist's popular songs
      return kind === 'ARTIST' ? `https://widget.deezer.com/widget/auto/artist/${id}/top_tracks` : `https://widget.deezer.com/widget/auto/${k}/${id}`
    case 'APPLE_MUSIC': {
      if (kind === 'ALBUM') return NUMERIC.test(id) ? `https://embed.music.apple.com/ua/album/${id}` : null
      if (kind === 'TRACK') {
        const m = APPLE_TRACK.exec(id)
        return m ? `https://embed.music.apple.com/ua/album/${m[1]}?i=${m[2]}` : null
      }
      if (kind === 'PLAYLIST') return APPLE_PLAYLIST.test(id) ? `https://embed.music.apple.com/ua/playlist/${id}` : null
      return null
    }
    case 'SOUNDCLOUD': {
      const ok = kind === 'ARTIST' ? SC_ARTIST.test(id) : kind === 'TRACK' ? SC_TRACK.test(id) : kind === 'PLAYLIST' ? SC_PLAYLIST.test(id) : false
      return ok ? `https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com/${id}`)}&auto_play=false&visual=false` : null
    }
    case 'BANDCAMP':
      return (kind === 'ALBUM' || kind === 'TRACK') && NUMERIC.test(id)
        ? `https://bandcamp.com/EmbeddedPlayer/${k}=${id}/size=large/tracklist=false/transparent=true/`
        : null
    default:
      return null
  }
}

const HEIGHTS: Record<MusicEmbed['provider'], { track: number; other: number }> = {
  SPOTIFY: { track: 152, other: 352 },
  DEEZER: { track: 150, other: 300 },
  APPLE_MUSIC: { track: 175, other: 450 },
  SOUNDCLOUD: { track: 166, other: 450 },
  BANDCAMP: { track: 120, other: 120 },
}

export const musicEmbedHeight = (e: MusicEmbed): number => HEIGHTS[e.provider][e.kind === 'TRACK' ? 'track' : 'other']
