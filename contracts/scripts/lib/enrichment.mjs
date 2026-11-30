// Збагачення профілів: порожні поля для всіх фікстур і демо-збагачення одного музиканта.
// Повторне застосування до вже збагаченого профілю дає той самий результат.
// `radio` — треки Deezer для випадкової музики карти (fixtures/radio-demo.json): `[{slug, track}]`; трек стає
// єдиним музичним вбудовуванням профілю (а в демо-профілі — додається після демо-музики).
export function withEnrichment(profile, demo, radio = []) {
  const tracks = radio.filter(entry => entry.slug === profile.slug).map(entry => entry.track);
  const base = {...profile,biography:null,projects:[],products:[],materials:{...profile.materials,music:tracks}};
  if (!demo || demo.slug !== profile.slug) return base;
  return {
    ...base,
    images:[...profile.images.filter(image => !demo.images.some(extra => extra.url === image.url)),...demo.images],
    biography:demo.biography,
    projects:demo.projects,
    products:demo.products,
    materials:{...base.materials,videos:demo.videos,music:[...demo.music,...tracks]}
  };
}

const DEEZER_ID = /^\d{1,12}$/;

/** `MapPin.hasTrack` (D-98): серед перших 20 музичних вбудовувань профілю є валідний трек Deezer. */
export function hasDeezerTrack(profile) {
  return (profile?.materials?.music ?? []).slice(0,20)
    .some(m => m.provider === 'DEEZER' && m.kind === 'TRACK' && DEEZER_ID.test(m.externalId));
}

/** Пін з `hasTrack` одразу після `hasAudio`, як його будує buildFixtures. */
export function withTrack(pin, hasTrack) {
  const {lat,lon,region,placeId,hasTrack:_,...head} = pin;
  return {...head,hasTrack,lat,lon,region,placeId};
}
