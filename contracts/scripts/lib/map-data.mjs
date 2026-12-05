// Compact map data (D-147): /map/dots and /map/details from the pins of /map/pins. Mirrors the backend's
// MapDataEncoder; contracts/test-vectors/map-data.json is generated from this module and both sides must agree on it.

/** `Discipline` of the contract in its order: MapDots.disciplines names a discipline by its index here. */
export const DISCIPLINES = ['MUSIC','PAINTING','SCULPTURE','ARCHITECTURE_DESIGN','ACTING','DIRECTING','LITERATURE','DIGITAL_MEDIA'];

/** Bits of MapDots.flags. */
export const FLAGS = {BAND:1, AUDIO:2, TRACK:4, INDEPENDENCE:8, SUBMITTED:16};

const byCodePoint = (a,b) => a < b ? -1 : a > b ? 1 : 0;

/** The order of both responses: by placeId, then by id (plain code-point order, as Java's String.compareTo). */
export function orderPins(pins) {
  return [...pins].sort((a,b) => byCodePoint(a.placeId,b.placeId) || byCodePoint(a.id,b.id));
}

const scaled = degrees => Math.round(degrees * 1e4);

/** A thumbs[] value that is an address as it is, not a path from thumbBase. */
export const isWholeUrl = value => /^(https?:\/\/|\/)/.test(value);

/** `thumbs[i]`: '' without a photo, a path from `thumbBase` with the pin's id as {id}, else the whole URL. */
export function thumbCode(pin, thumbBase) {
  const url = pin.thumbUrl;
  if (!url) return '';
  if (!thumbBase || !url.startsWith(thumbBase)) return url;
  const path = url.slice(thumbBase.length).replaceAll(pin.id,'{id}');
  // a path that would read as a whole URL must stay one
  return isWholeUrl(path) ? url : path;
}

/** {dots, details} of the pins, both with `version`. */
export function encodeMapData(version, pins, thumbBase) {
  const ordered = orderPins(pins);
  const places = [];
  const regions = [];
  const counts = [];
  for (const pin of ordered) {
    if (places.at(-1) === pin.placeId) counts[counts.length - 1]++;
    else {
      places.push(pin.placeId);
      regions.push(pin.region);
      counts.push(1);
    }
  }
  let lat = 0;
  let lon = 0;
  const dots = {
    version, places, regions, counts,
    lat: ordered.map(pin => { const v = scaled(pin.lat); const d = v - lat; lat = v; return d; }),
    lon: ordered.map(pin => { const v = scaled(pin.lon); const d = v - lon; lon = v; return d; }),
    disciplines: ordered.map(pin => (pin.disciplines ?? ['MUSIC']).map(d => {
      const i = DISCIPLINES.indexOf(d);
      if (i < 0) throw new Error('Unknown discipline ' + d);
      return String(i);
    }).join('')),
    flags: ordered.map(pin => (pin.kind === 'BAND' ? FLAGS.BAND : 0) | (pin.hasAudio ? FLAGS.AUDIO : 0) | (pin.hasTrack ? FLAGS.TRACK : 0)
      | (pin.independenceBorn ? FLAGS.INDEPENDENCE : 0) | (pin.submitted ? FLAGS.SUBMITTED : 0))
  };
  const details = {
    version, thumbBase,
    ids: ordered.map(pin => pin.id),
    slugs: ordered.map(pin => pin.slug),
    names: ordered.map(pin => pin.name),
    thumbs: ordered.map(pin => thumbCode(pin,thumbBase))
  };
  return {dots, details};
}

/** The pins back from both responses, in their order (the web decoder does the same). */
export function decodeMapData(dots, details) {
  const pins = [];
  let lat = 0;
  let lon = 0;
  let i = 0;
  dots.places.forEach((placeId,g) => {
    for (let k = 0; k < dots.counts[g]; k++, i++) {
      lat += dots.lat[i];
      lon += dots.lon[i];
      const thumb = details.thumbs[i];
      const flags = dots.flags[i];
      const id = details.ids[i];
      pins.push({
        id, slug:details.slugs[i], name:details.names[i], kind:flags & FLAGS.BAND ? 'BAND' : 'PERSON',
        lat:lat / 1e4, lon:lon / 1e4, region:dots.regions[g], placeId,
        ...(thumb && {thumbUrl:isWholeUrl(thumb) ? thumb : details.thumbBase + thumb.replaceAll('{id}',id)}),
        hasAudio:Boolean(flags & FLAGS.AUDIO), hasTrack:Boolean(flags & FLAGS.TRACK),
        disciplines:[...dots.disciplines[i]].map(c => DISCIPLINES[Number(c)]),
        ...(flags & FLAGS.INDEPENDENCE && {independenceBorn:true}),
        ...(flags & FLAGS.SUBMITTED && {submitted:true})
      });
    }
  });
  return pins;
}

/**
 * The pins of a part of /map/dots and /map/details (D-154): `discipline` keeps the pins that have it, `withoutDiscipline`
 * those that do not; both may be given, none keeps all. A part is encoded by itself (encodeMapData of these pins).
 */
export function selectPins(pins, {discipline, withoutDiscipline} = {}) {
  return pins.filter(pin => {
    const ds = pin.disciplines ?? ['MUSIC'];
    return (!discipline || ds.includes(discipline)) && (!withoutDiscipline || !ds.includes(withoutDiscipline));
  });
}

/**
 * Born in independent Ukraine (D-156): a full date from 1991-08-24, a year and month from 1991-09, a year alone from
 * 1992; no date (or one that is not a PartialDate) is not. The backend's IndependenceGeneration does the same.
 */
export function independenceBorn(birth) {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(birth ?? '');
  if (!m) return false;
  const [, y, mo, d] = m;
  if (d) return `${y}-${mo}-${d}` >= '1991-08-24';
  if (mo) return `${y}-${mo}` >= '1991-09';
  return Number(y) >= 1992;
}
