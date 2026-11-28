import type { MusicEmbed } from "../backend/types.ts";

type Provider = MusicEmbed["provider"];
type Kind = MusicEmbed["kind"];

const SPOTIFY = /^[A-Za-z0-9]{22}$/;
const NUMERIC = /^\d{1,12}$/;
const APPLE_TRACK = /^\d{1,12}:\d{1,12}$/;
const SOUNDCLOUD_ARTIST = /^[a-z0-9_-]{1,64}$/;
const BANDCAMP = /^\d+$/;

/**
 * Whether `externalId` is acceptable for this provider and kind. Mirrors the backend's `MusicEmbedIds` and the web's
 * `embeds.ts`: Spotify 22 alphanumerics; Deezer digits; Apple album digits, track `collectionId:trackId`, no artist;
 * SoundCloud artist slug only; Bandcamp album/track numeric.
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
      return false;
    case "SOUNDCLOUD":
      return kind === "ARTIST" && SOUNDCLOUD_ARTIST.test(externalId);
    case "BANDCAMP":
      return (kind === "ALBUM" || kind === "TRACK") && BANDCAMP.test(externalId);
    default:
      return false;
  }
}
