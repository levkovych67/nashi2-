import type { MusicEmbed } from "../backend/types.ts";

type Provider = MusicEmbed["provider"];
type Kind = MusicEmbed["kind"];

const SPOTIFY = /^[A-Za-z0-9]{22}$/;
const NUMERIC = /^\d{1,12}$/;
const APPLE_TRACK = /^\d{1,12}:\d{1,12}$/;
const APPLE_PLAYLIST = /^pl\.[A-Za-z0-9-]{1,64}$/;
const SC_ARTIST = /^[a-z0-9_-]{1,64}$/;
const SC_TRACK = /^[a-z0-9_-]{1,64}\/[a-z0-9_-]{1,128}$/;
const SC_PLAYLIST = /^[a-z0-9_-]{1,64}\/sets\/[a-z0-9_-]{1,128}$/;

/**
 * Whether `externalId` is acceptable for this provider and kind. Mirrors the backend's `MusicEmbedIds` and the web's
 * `embeds.ts`: Spotify 22 alphanumerics; Deezer digits; Apple album digits, track `collectionId:trackId`, playlist `pl.<id>`, no artist;
 * SoundCloud artist slug, `user/track`, `user/sets/playlist`; Bandcamp album/track digits (1-12).
 */
export function isValidEmbed(provider: Provider, kind: Kind, externalId: string): boolean {
  switch (provider) {
    case "SPOTIFY":
      return SPOTIFY.test(externalId);
    case "DEEZER":
      return NUMERIC.test(externalId);
    case "APPLE_MUSIC":
      if (kind === "ALBUM") return NUMERIC.test(externalId);
      if (kind === "TRACK") return APPLE_TRACK.test(externalId);
      if (kind === "PLAYLIST") return APPLE_PLAYLIST.test(externalId);
      return false;
    case "SOUNDCLOUD":
      if (kind === "ARTIST") return SC_ARTIST.test(externalId);
      if (kind === "TRACK") return SC_TRACK.test(externalId);
      if (kind === "PLAYLIST") return SC_PLAYLIST.test(externalId);
      return false;
    case "BANDCAMP":
      return (kind === "ALBUM" || kind === "TRACK") && NUMERIC.test(externalId);
    default:
      return false;
  }
}
