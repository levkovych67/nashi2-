import { isValidEmbed } from "./embedIds.ts";
import type { MusicCandidate, SourceError } from "./types.ts";

/** Spotify is used through its player only: the artist id (from Wikidata or the artist's links) becomes an ARTIST embed; no network. */
export function spotifyData(artistId: string): { music: MusicCandidate[]; errors: SourceError[] } {
  if (!isValidEmbed("SPOTIFY", "ARTIST", artistId)) return { music: [], errors: [{ source: "spotify", message: `Некоректний Spotify ID «${artistId}»` }] };
  return {
    music: [{ id: `sp-artist-${artistId}`, provider: "SPOTIFY", kind: "ARTIST", externalId: artistId, title: null, url: `https://open.spotify.com/artist/${artistId}`, sourceId: "spotify" }],
    errors: [],
  };
}
