import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { REGIONS } from '../lib/regions.mjs';
import { DISCIPLINES } from '../lib/map-data.mjs';
const base = new URL('../../fixtures/', import.meta.url);
const read = path => JSON.parse(readFileSync(new URL(path,base),'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,8);
const {version,pins} = read('map-pins.json');
const regions = read('map-regions.json');
const places = read('map-places.json');
const filters = read('filters.json');
const index = read('musicians/index.json');
const slugs = read('profile-slugs.json');
const details = slugs.map(slug=>read('musicians/'+slug+'.json'));
const pinBySlug = new Map(pins.map(pin=>[pin.slug,pin]));
const stats = (rows,key) => {
  const map = new Map();
  for (const row of rows) map.set(row[key],(map.get(row[key]) ?? 0) + 1);
  return map;
};
test('published map aggregates, region filters, and places-search agree with every pin', () => {
  assert.equal(version,digest(pins));
  assert.ok(pins.length >= 3500);
  assert.equal(new Set(pins.map(p=>p.id)).size,pins.length);
  assert.equal(pinBySlug.size,pins.length);
  assert.deepEqual(regions.map(r=>r.code),REGIONS.map(r=>r.code));
  const regionCounts = stats(pins,'region');
  const placeCounts = stats(pins,'placeId');
  for (const r of regions) {
    assert.equal(r.count,regionCounts.get(r.code) ?? 0);
    assert.ok(r.center.length===2 && r.bbox.length===4 && [...r.center,...r.bbox].every(Number.isFinite));
    assert.ok(r.center[0]>=r.bbox[0] && r.center[0]<=r.bbox[2] && r.center[1]>=r.bbox[1] && r.center[1]<=r.bbox[3]);
  }
  assert.equal(places.length,placeCounts.size);
  for (const p of places) assert.equal(p.count,placeCounts.get(p.placeId));
  const search = read('places-search.json');
  assert.deepEqual(search.map(p=>p.placeId),places.map(p=>p.placeId));
  for (const p of search) assert.equal(p.regionName,REGIONS.find(r=>r.code===p.region)?.name);
  assert.deepEqual(filters[0],{key:'region',label:'Область',type:'MULTI_SELECT',options:regions.map(r=>({value:r.code,label:r.name,count:r.count}))});
  // D-145: every discipline with the pins that have it (a pin with two disciplines counts in both)
  assert.equal(filters.length,2);
  assert.deepEqual({...filters[1],options:undefined},{key:'discipline',label:'Тип митця',type:'MULTI_SELECT',options:undefined});
  assert.deepEqual(filters[1].options.map(o=>o.value),DISCIPLINES);
  for (const o of filters[1].options) assert.equal(o.count,pins.filter(p=>p.disciplines.includes(o.value)).length,o.value);
  for (const pin of pins) {
    assert.ok(pin.disciplines.length >= 1 && pin.disciplines.every(d=>DISCIPLINES.includes(d)),pin.slug);
    assert.equal(new Set(pin.disciplines).size,pin.disciplines.length,pin.slug);
  }
  for (const item of index.items) assert.deepEqual(item.disciplines,pinBySlug.get(item.slug).disciplines);
  assert.equal(index.totalItems,pins.length);
  assert.ok(index.page===0 && index.size===20 && index.items.length===20 && index.totalPages===Math.ceil(pins.length/20));
  for (const item of index.items) assert.ok(slugs.includes(item.slug));
});
test('committed selection covers agreed sample quotas and links attribution to each original', () => {
  assert.deepEqual(readdirSync(new URL('musicians/',base)).sort(),['index.json',...slugs.map(s=>s+'.json')].sort());
  const wiki = details.filter(d=>d.textSource);
  const demo = read('disciplines-demo.json');
  const other = details.filter(d=>!d.disciplines.includes('MUSIC'));
  for (const [minimum,count] of [
    [40,wiki.length],[10,wiki.filter(d=>d.kind==='BAND').length],[25,wiki.filter(d=>d.kind==='PERSON').length],
    [15,wiki.filter(d=>d.images.length).length],[8,wiki.filter(d=>!d.images.length).length],
    [12,wiki.filter(d=>d.hasAudio).length],[12,wiki.filter(d=>!d.hasAudio).length],[5,wiki.filter(d=>d.youtubeChannelUrl).length]
  ]) assert.ok(count>=minimum, 'sample count '+ count +' < '+ minimum);
  assert.equal(details.length-wiki.length,3+demo.length);
  // the fictional artists of the other disciplines (D-136): every one of the seven, and so marked
  assert.equal(other.length+details.filter(d=>d.disciplines[0]!=='MUSIC' && d.disciplines.includes('MUSIC')).length,demo.length);
  assert.deepEqual(new Set(details.flatMap(d=>d.disciplines)),new Set(DISCIPLINES));
  for (const d of details) {
    const pin = pinBySlug.get(d.slug);
    assert.equal(pin.id,d.id);
    assert.deepEqual(d.disciplines,pin.disciplines);
    assert.ok(d.gender === null || ['FEMALE','MALE'].includes(d.gender));
    assert.equal(d.hasAudio,pin.hasAudio);
    // D-170, D-165: the profile says what the pin's colour says, and who suggested it
    assert.equal(d.submitted,pin.submitted === true,d.slug+' submitted');
    if (!d.submitted) assert.equal(d.submittedBy,null);
    else assert.ok(d.submittedBy === null || ['SELF','OTHER'].includes(d.submittedBy));
    const clipIds = new Set(d.materials.clips.map(c=>c.clipId));
    for (const w of d.materials.works) {
      if (w.clipId) assert.ok(clipIds.has(w.clipId),d.slug+': '+w.title+' plays one of the clips');
      if (w.image?.uploaded) assert.equal(w.image.credit,null,'an uploaded picture has no credit');
    }
    assert.equal(d.origin.lat,pin.lat);
    assert.equal(d.origin.lon,pin.lon);
    assert.ok(d.summary.length <= 300 && d.description.length <= 2000);
    assert.ok(d.genres.length <= 5);
    for (const date of Object.values(d.dates)) assert.ok(date===null || /^\d{4}(-\d{2}){0,2}$/.test(date));
    if (d.textSource) {
      assert.equal(d.textSource.type,'WIKIPEDIA');
      assert.equal(d.textSource.license,'CC BY-SA 4.0');
      assert.ok(URL.canParse(d.textSource.url));
      assert.ok(['FORMATION','BIRTH'].includes(d.origin.basis));
      for (const img of d.images) assert.ok(img.credit.author && img.credit.license && URL.canParse(img.credit.sourceUrl));
    } else if (d.disciplines.includes('MUSIC')) {
      assert.equal(d.images[0].credit,null);
      assert.equal(d.origin.basis,'ORIGIN');
    } else {
      assert.match(d.summary,/^Вигаданий профіль/);
      assert.equal(d.origin.basis,'BIRTH');
      assert.ok(d.gender);
      for (const w of d.materials.works) if (w.image) assert.equal(w.image.credit.license,'CC0');
    }
  }
});
test('pins with a track are exactly the profiles with a valid Deezer TRACK (the map radio pool, D-98)', () => {
  const radio = read('radio-demo.json');
  const withTrack = pins.filter(p=>p.hasTrack).map(p=>p.slug).sort();
  assert.ok(withTrack.length >= 5, 'the radio needs a pool to pick from');
  assert.deepEqual(withTrack,radio.map(r=>r.slug).sort());
  for (const pin of pins) assert.equal(typeof pin.hasTrack,'boolean');
  for (const {slug,track} of radio) {
    assert.ok(slugs.includes(slug),slug+' has a profile');
    assert.equal(track.provider,'DEEZER');
    assert.equal(track.kind,'TRACK');
    assert.match(track.externalId,/^\d{1,12}$/);
    assert.ok(read('musicians/'+slug+'.json').materials.music.some(m=>m.externalId===track.externalId));
  }
});
test('all advertised fragments resolve to local WAV files with truthful source and duration', () => {
  const playable = pins.filter(p=>p.hasAudio);
  assert.deepEqual(readdirSync(new URL('fragments/',base)).sort(),playable.map(p=>p.id+'.json').sort());
  for (const pin of playable) {
    const f = read('fragments/'+pin.id+'.json');
    assert.match(f.url,/^\/fixtures\/audio\/clip-0[1-6]\.wav$/);
    assert.equal(f.source,'UPLOAD');
    assert.match(f.attribution,/Синтетичний/);
    assert.ok(f.startSec >= 0 && f.durationSec > 0 && f.startSec + f.durationSec <= 15);
    assert.ok(f.fadeInMs===300 && f.fadeOutMs===600);
  }
});
test('regeneration from an available V1 snapshot reproduces the published pins and profiles', async t => {
  const source = process.env.NASHI_DRY_RUN;
  if (!source) return t.skip('Задайте NASHI_DRY_RUN для звірки з локальним знімком V1.');
  const {buildFixtures} = await import('../lib/fixtures.mjs');
  const jsonFile = path => JSON.parse(readFileSync(path,'utf8'));
  const extras = jsonFile(new URL('../fixture-extras.json',import.meta.url));
  const meta = jsonFile(new URL('../../geo/regions-meta.json',import.meta.url));
  const generated = buildFixtures(jsonFile(source),meta,extras,read('enrichment-demo.json'),read('radio-demo.json'));
  assert.deepEqual(generated.pins,{version,pins});
  assert.deepEqual(generated.regions,regions);
  assert.deepEqual(generated.places,places);
  assert.deepEqual(generated.index,index);
  for (const detail of details) assert.deepEqual(generated.details[detail.slug],detail);
});
test('demo enrichment is applied to one musician and its music embeds have valid external ids', () => {
  const demo = read('enrichment-demo.json');
  const rules = {
    SPOTIFY:{ARTIST:/^[A-Za-z0-9]{22}$/,ALBUM:/^[A-Za-z0-9]{22}$/,TRACK:/^[A-Za-z0-9]{22}$/,PLAYLIST:/^[A-Za-z0-9]{22}$/},
    DEEZER:{ARTIST:/^\d{1,12}$/,ALBUM:/^\d{1,12}$/,TRACK:/^\d{1,12}$/,PLAYLIST:/^\d{1,12}$/},
    APPLE_MUSIC:{ALBUM:/^\d{1,12}$/,TRACK:/^\d{1,12}:\d{1,12}$/,PLAYLIST:/^pl\.[A-Za-z0-9-]{1,64}$/},
    SOUNDCLOUD:{ARTIST:/^[a-z0-9_-]{1,64}$/,TRACK:/^[a-z0-9_-]{1,64}\/[a-z0-9_-]{1,128}$/,PLAYLIST:/^[a-z0-9_-]{1,64}\/sets\/[a-z0-9_-]{1,128}$/},
    BANDCAMP:{ALBUM:/^\d{1,12}$/,TRACK:/^\d{1,12}$/}
  };
  const enriched = details.filter(d=>d.biography);
  assert.deepEqual(enriched.map(d=>d.slug),[demo.slug]);
  const d = enriched[0];
  assert.equal(d.biography.paragraphs.length,3);
  assert.equal(d.biography.sources.length,2);
  assert.equal(d.materials.music.length,5);
  assert.deepEqual(d.materials.music.map(m=>m.provider).sort(),['APPLE_MUSIC','BANDCAMP','DEEZER','SOUNDCLOUD','SPOTIFY']);
  for (const m of d.materials.music) assert.match(m.externalId,rules[m.provider][m.kind],m.provider+' '+m.kind);
  assert.equal(d.projects.length,3);
  assert.ok(d.projects.some(p=>p.musicianSlug && slugs.includes(p.musicianSlug) && p.musicianSlug !== d.slug));
  assert.equal(d.products.length,2);
  assert.equal(d.materials.videos.length,3);
  // the rest have no enrichment; the radio pool (radio-demo.json) carries just its Deezer track
  const radio = new Map(read('radio-demo.json').map(r=>[r.slug,[r.track]]));
  for (const x of details.filter(x=>!x.biography)) {
    assert.deepEqual([x.projects,x.products,x.materials.music],[[],[],radio.get(x.slug) ?? []]);
  }
});

test('the demo submissions: one suggested by the artist with uploaded tracks and a cover, one by a visitor (D-165)', () => {
  const self = read('musicians/midnyi-papir.json');
  assert.equal(self.submittedBy,'SELF');
  assert.equal(self.materials.works.filter(w=>w.clipId).length,2);
  assert.ok(self.materials.works.some(w=>w.image?.uploaded && w.type==='ALBUM'));
  const other = read('musicians/tykha-liniia.json');
  assert.equal(other.submittedBy,'OTHER');
  assert.ok(other.materials.works.every(w=>w.image?.uploaded));
  // born in independent Ukraine and added through the V1 form: yellow over light blue (D-169)
  const v1 = read('musicians/artur-lohai.json');
  assert.equal(v1.submitted,true);
  assert.equal(v1.submittedBy,null);
});
