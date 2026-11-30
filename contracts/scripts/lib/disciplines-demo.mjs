// Artists of the other disciplines (D-136) in the fixtures: fictional profiles (fixtures/disciplines-demo.json, each
// marked so in its text), so the studio and the web mocks have a painter, a poet, an actor… next to the V1 musicians.
// Every V1 profile and pin gets `disciplines: ["MUSIC"]` and the profiles `gender: null` (V1 knows no gender).
import { REGIONS } from './regions.mjs';
import { fixtureId, hash, pinFor } from './pin.mjs';
import { slugify } from './translit.mjs';
import { DISCIPLINES } from './map-data.mjs';

const fixedDate = '2026-11-08T18:35:57Z';
const regionNames = new Map(REGIONS.map(row => [row.code,row.name]));
const collator = new Intl.Collator('uk');
const nameOrder = (a,b) => collator.compare(a.name,b.name) || a.id.localeCompare(b.id);
const byCodePoint = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const DISCIPLINE_LABELS = {
  MUSIC:'Музика', PAINTING:'Живопис і графіка', SCULPTURE:'Скульптура', ARCHITECTURE_DESIGN:'Архітектура й дизайн',
  ACTING:'Акторство', DIRECTING:'Режисура', LITERATURE:'Література', DIGITAL_MEDIA:'Цифрові медіа'
};
export const DEMO_CREDIT_AUTHOR = 'Студія «Наші» (вигадане демо)';

/** A V1 profile with its discipline and unknown gender right after `kind`; a demo profile keeps its own. */
export function withDisciplines(profile) {
  const {id,slug,name,kind,disciplines,gender,...rest} = profile;
  return {id,slug,name,kind,disciplines:disciplines ?? ['MUSIC'],gender:gender ?? null,...rest};
}

/** A pin with `disciplines` last, as the backend writes it. */
export function pinWithDisciplines(pin, disciplines) {
  const {disciplines:_, ...rest} = pin;
  return {...rest,disciplines:disciplines ?? pin.disciplines ?? ['MUSIC']};
}

const workImage = n => {
  const url = '/fixtures/img/work-' + n + '.svg';
  return {url,thumbUrl:url,credit:{author:DEMO_CREDIT_AUTHOR,license:'CC0',licenseUrl:null,sourceUrl:url}};
};

/** The profile of a demo record at its place (a place of the fixtures). */
export function demoProfile(record, place, slug) {
  const id = fixtureId(record.qid);
  const pin = pinFor(id,place,'SETTLEMENT');
  const bytes = hash(id);
  const portrait = record.portrait ? '/fixtures/img/portrait-' + record.portrait + '.svg' : null;
  return {
    id,slug,name:record.name,kind:'PERSON',disciplines:record.disciplines,gender:record.gender,
    tagline:record.tagline,summary:record.summary,description:record.summary,textSource:null,
    images:portrait ? [{url:portrait,thumbUrl:portrait,alt:record.name,credit:null}] : [],
    origin:{
      placeId:place.placeId,placeName:place.name,region:place.region,regionName:regionNames.get(place.region),
      basis:'BIRTH',precision:'SETTLEMENT',lat:pin.lat,lon:pin.lon
    },
    dates:{birth:record.dates.birth ?? null,death:record.dates.death ?? null,activeFrom:null,activeTo:null},
    genres:record.genres,
    materials:{
      clips:[],
      works:record.works.map(w => ({title:w.title,year:w.year ?? null,type:w.type,url:null,image:w.image ? workImage(w.image) : null})),
      videos:[],music:[]
    },
    links:[],youtubeChannelUrl:null,likesCount:bytes[3]*37 + bytes[4],hasAudio:false,updatedAt:fixedDate,
    biography:null,projects:[],products:[]
  };
}

/** The pin of a profile (`MapPin`, the key order of map-pins.json). */
export function pinOf(profile) {
  const thumb = profile.images[0]?.thumbUrl;
  const {lat,lon,region,placeId} = profile.origin;
  return {
    id:profile.id,slug:profile.slug,name:profile.name,kind:profile.kind,...(thumb && {thumbUrl:thumb}),
    hasAudio:profile.hasAudio,hasTrack:false,lat,lon,region,placeId,disciplines:profile.disciplines
  };
}

/** `MusicianListItem` of a profile. */
export function listItemOf(profile) {
  const thumb = profile.images[0]?.thumbUrl;
  return {
    id:profile.id,slug:profile.slug,name:profile.name,kind:profile.kind,...(thumb && {thumbUrl:thumb}),
    hasAudio:profile.hasAudio,placeName:profile.origin?.placeName ?? null,region:profile.origin?.region ?? null,
    likesCount:profile.likesCount,disciplines:profile.disciplines
  };
}

/** The filters of /filters: the 27 regions and the eight disciplines with their pin counts. */
export function filtersOf(regions, pins) {
  const perDiscipline = new Map();
  for (const pin of pins) for (const d of new Set(pin.disciplines)) perDiscipline.set(d,(perDiscipline.get(d) ?? 0) + 1);
  return [
    {key:'region',label:'Область',type:'MULTI_SELECT',options:regions.map(({code,name,count}) => ({value:code,label:name,count}))},
    {key:'discipline',label:'Тип митця',type:'MULTI_SELECT',options:DISCIPLINES.map(
      d => ({value:d,label:DISCIPLINE_LABELS[d],count:perDiscipline.get(d) ?? 0})
    )}
  ];
}

/**
 * Adds the demo artists to a fixture set ({pins, places, regions, index, details}; demo artists already in it are
 * replaced, those at a place the set does not have are left out) and recomputes what depends on the pins: the counts of regions and places, the filters, the list. Returns
 * the new set, with `filters` and `placeSearch`.
 */
export function withDisciplinesDemo(set, records) {
  const demoIds = new Set(records.map(r => fixtureId(r.qid)));
  const details = Object.fromEntries(Object.entries(set.details)
    .filter(([,profile]) => !demoIds.has(profile.id)).map(([slug,profile]) => [slug,withDisciplines(profile)]));
  const kept = set.pins.pins.filter(pin => !demoIds.has(pin.id)).map(pin => pinWithDisciplines(pin));
  const taken = new Set(['index',...kept.map(pin => pin.slug)]);
  const placeById = new Map(set.places.map(place => [place.placeId,place]));
  // a record whose place the set does not have (a small sample snapshot) is left out
  const demo = records.filter(record => placeById.has(record.placeId))
    .map(record => demoProfile(record,placeById.get(record.placeId),slugify(record.name,taken)));
  for (const profile of demo) details[profile.slug] = profile;
  const pinItems = [...kept,...demo.map(pinOf)].sort((a,b) => byCodePoint(a.id,b.id));
  const pins = {version:hash(JSON.stringify(pinItems)).toString('hex').slice(0,8),pins:pinItems};

  const placeCounts = new Map();
  const regionCounts = new Map();
  for (const pin of pinItems) {
    placeCounts.set(pin.placeId,(placeCounts.get(pin.placeId) ?? 0) + 1);
    regionCounts.set(pin.region,(regionCounts.get(pin.region) ?? 0) + 1);
  }
  const places = set.places.map(place => ({...place,count:placeCounts.get(place.placeId) ?? 0}))
    .filter(place => place.count > 0)
    .sort((a,b) => b.count-a.count || collator.compare(a.name,b.name) || byCodePoint(a.placeId,b.placeId));
  const regions = set.regions.map(region => ({...region,count:regionCounts.get(region.code) ?? 0}));
  const placeSearch = places.map(({count,...place}) => ({...place,regionName:regionNames.get(place.region)}));

  const listed = [...set.index.items.filter(item => !demoIds.has(item.id)).map(item => ({...item,disciplines:item.disciplines ?? ['MUSIC']})),
    ...demo.map(listItemOf)].sort(nameOrder).slice(0,20);
  const index = {items:listed,page:0,size:20,totalItems:pinItems.length,totalPages:Math.ceil(pinItems.length / 20)};
  return {...set,pins,places,regions,placeSearch,filters:filtersOf(regions,pinItems),index,details};
}

const PALETTES = [
  ['#f3e6cf','#7a3b2e','#d9a441'], ['#dfe9f2','#22405c','#c86b3c'], ['#e8efe1','#2f5233','#b5473a'],
  ['#f2e2e6','#5b2a45','#e0a458'], ['#e4e1f3','#2d2a5c','#4fa3a5'], ['#efe9dd','#3c3a36','#9b2d30'],
  ['#e3edf0','#164e63','#f2b134'], ['#1f1d2b','#7fe3d4','#f25f8a']
];

/** An abstract portrait for a demo profile (no real person behind it). */
export function portraitSvg(n) {
  const [bg,fg,accent] = PALETTES[(n - 1) % PALETTES.length];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="' + bg + '"/>'
    + '<circle cx="200" cy="160" r="78" fill="' + fg + '"/><path d="M70 400c10-90 62-140 130-140s120 50 130 140Z" fill="' + fg + '"/>'
    + '<circle cx="' + (120 + n * 30) + '" cy="70" r="26" fill="' + accent + '"/></svg>\n';
}

/** An abstract picture of a demo work: a landscape, a still life, a figure, a building, a media piece. */
export function workSvg(n) {
  const [bg,fg,accent] = PALETTES[(n - 1) % PALETTES.length];
  const scenes = [
    '<path d="M0 260 120 150l70 70 90-110 120 150v140H0Z" fill="' + fg + '"/><circle cx="300" cy="80" r="34" fill="' + accent + '"/>',
    '<ellipse cx="200" cy="150" rx="70" ry="88" fill="' + fg + '"/><path d="M90 400c0-90 50-150 110-150s110 60 110 150Z" fill="' + accent + '"/>',
    '<path d="M0 230c80-60 150 40 230-10s120-40 170 0v180H0Z" fill="' + fg + '"/><path d="M0 300c90-40 160 30 250 0s110-20 150 10v90H0Z" fill="' + accent + '"/>',
    '<rect x="150" y="200" width="100" height="120" rx="12" fill="' + fg + '"/><circle cx="180" cy="170" r="30" fill="' + accent + '"/><circle cx="235" cy="160" r="24" fill="' + accent + '"/><circle cx="205" cy="125" r="20" fill="' + accent + '"/>',
    '<rect x="130" y="70" width="140" height="170" rx="70" fill="' + fg + '"/><rect x="110" y="250" width="180" height="150" fill="' + accent + '"/>',
    '<path d="M200 60c50 0 80 40 80 90 0 40-20 60-20 100h-120c0-40-20-60-20-100 0-50 30-90 80-90Z" fill="' + fg + '"/><rect x="130" y="250" width="140" height="40" fill="' + accent + '"/><rect x="110" y="290" width="180" height="70" fill="' + fg + '"/>',
    '<rect x="60" y="150" width="280" height="200" fill="' + fg + '"/><path d="M40 150 200 60l160 90Z" fill="' + accent + '"/>'
      + [0,1,2,3].map(i => '<rect x="' + (90 + i * 60) + '" y="190" width="30" height="120" fill="' + bg + '"/>').join(''),
    [0,1,2,3,4,5,6,7].map(i => '<rect x="' + (40 + i * 40) + '" y="' + (120 + ((i * 53) % 140)) + '" width="28" height="28" fill="' + (i % 2 ? accent : fg) + '"/>').join('')
      + '<path d="M20 330c60-40 120 40 180 0s120-40 180 0" fill="none" stroke="' + fg + '" stroke-width="10"/>'
  ];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="' + bg + '"/>'
    + scenes[(n - 1) % scenes.length] + '</svg>\n';
}

/** Numbers of the portraits and work pictures the demo records use. */
export function demoImages(records) {
  const portraits = [...new Set(records.map(r => r.portrait).filter(Boolean))].sort((a,b) => a-b);
  const works = [...new Set(records.flatMap(r => r.works.map(w => w.image)).filter(Boolean))].sort((a,b) => a-b);
  return {portraits,works};
}
