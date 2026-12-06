import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, readdirSync, existsSync, renameSync, rmSync, openSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildFixtures } from './lib/fixtures.mjs';
import { hasDeezerTrack, withEnrichment, withTrack } from './lib/enrichment.mjs';
import { demoImages, portraitSvg, withDisciplinesDemo, workSvg } from './lib/disciplines-demo.mjs';
import { withSubmission } from './lib/submitted-demo.mjs';
import { encodeMapData, independenceBorn } from './lib/map-data.mjs';
import { synthClip, writeWav } from './lib/wav.mjs';

const scripts = dirname(fileURLToPath(import.meta.url));
const {values} = parseArgs({
  options:{'patch-only':{type:'boolean'},'dry-run':{type:'string'},'regions-meta':{type:'string'},out:{type:'string'}}
});
const usage = 'Usage: node scripts/build-fixtures.mjs --dry-run <V1.json> [--regions-meta <regions-meta.json>] [--out <fixtures>]\n   or: node scripts/build-fixtures.mjs --patch-only [--out <fixtures>]';
const readJson = path => JSON.parse(readFileSync(path,'utf8'));
const demo = readJson(join(scripts,'../fixtures/enrichment-demo.json'));
const radio = readJson(join(scripts,'../fixtures/radio-demo.json'));
const disciplinesDemo = readJson(join(scripts,'../fixtures/disciplines-demo.json'));
/** Where the fixture's own avatars would be (none of the V1 photos is ours): thumbBase of /map/details. */
const THUMB_BASE = 'https://cdn.nashi.example/';
/** The V1 records do not say which came by the V1 form; one born in 1993 stands for them: yellow over light blue (D-169). */
const V1_FORM_DEMO = ['artur-lohai'];
const writeJsonFile = (path,value) => writeFileSync(path,JSON.stringify(value,null,2)+'\n');
/** map-dots.json and map-details.json (D-147) from the pins of map-pins.json. */
function writeMapData(dir, pins) {
  const {dots,details} = encodeMapData(pins.version,pins.pins,THUMB_BASE);
  writeJsonFile(join(dir,'map-dots.json'),dots);
  writeJsonFile(join(dir,'map-details.json'),details);
}
/**
 * `independenceBorn` on the pins of the profiles born in independent Ukraine (D-156), from their `dates.birth`, and
 * `submitted` (D-169) on the pins added by people: the demo submissions of fixture-extras.json and V1_FORM_DEMO; the
 * others go without them (absent = no or unknown). The version is the digest of the pins again.
 */
function withIndependence(set) {
  const born = new Set(Object.values(set.details).filter(p => independenceBorn(p.dates?.birth)).map(p => p.slug));
  const submitted = new Set(readJson(join(scripts,'fixture-extras.json')).map(e => e.name));
  const pins = set.pins.pins.map(({independenceBorn:_, submitted:__, ...pin}) => ({
    ...pin,
    ...(born.has(pin.slug) && {independenceBorn:true}),
    ...((submitted.has(pin.name) || V1_FORM_DEMO.includes(pin.slug)) && {submitted:true}),
  }));
  const yellow = new Set(pins.filter(pin => pin.submitted).map(pin => pin.slug));
  // every profile says whether people added it and who (MusicianDetails.submitted, submittedBy; D-170, D-165)
  const details = Object.fromEntries(Object.entries(set.details)
    .map(([slug,profile]) => [slug,withSubmission(profile,yellow.has(slug))]));
  return {...set, details, pins:{version:createHash('sha256').update(JSON.stringify(pins)).digest('hex').slice(0,8), pins}};
}
/** The demo portraits and work pictures of disciplines-demo.json. */
function writeDemoImages(dir) {
  const {portraits,works} = demoImages(disciplinesDemo);
  for (const n of portraits) writeFileSync(join(dir,'img','portrait-'+n+'.svg'),portraitSvg(n));
  for (const n of works) writeFileSync(join(dir,'img','work-'+n+'.svg'),workSvg(n));
}
if (values['patch-only']) {
  // Без мережі й знімка V1: дописує поля збагачення в наявні профілі (демо-збагачення з enrichment-demo.json, треки
  // випадкової музики з radio-demo.json), `hasTrack` і дисципліни в піни, митців інших дисциплін
  // (disciplines-demo.json, D-136) з перерахованими областями, пунктами, фільтрами й списком, і стовпчикові дані карти.
  const root = resolve(values.out ?? join(scripts,'../fixtures'));
  const dir = join(root,'musicians');
  const files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'index.json').map(f => f.slice(0,-5));
  // the order of profile-slugs.json first (the order buildFixtures writes), then any profile it does not list
  const listed = readJson(join(root,'profile-slugs.json')).filter(slug => files.includes(slug));
  const slugs = [...listed,...files.filter(slug => !listed.includes(slug))];
  const tracks = new Set();
  const details = {};
  for (const slug of slugs) {
    const profile = withEnrichment(readJson(join(dir,slug+'.json')),demo,radio);
    if (hasDeezerTrack(profile)) tracks.add(slug);
    details[slug] = profile;
  }
  const read = name => readJson(join(root,name));
  const pins = read('map-pins.json').pins.map(pin => withTrack(pin,tracks.has(pin.slug)));
  const set = withIndependence(withDisciplinesDemo({pins:{pins},places:read('map-places.json'),regions:read('map-regions.json'),
    index:read('musicians/index.json'),details},disciplinesDemo));
  for (const slug of slugs) if (!set.details[slug]) rmSync(join(dir,slug+'.json'));
  for (const [slug,profile] of Object.entries(set.details)) writeJsonFile(join(dir,slug+'.json'),profile);
  writeJsonFile(join(root,'map-pins.json'),set.pins);
  writeJsonFile(join(root,'map-places.json'),set.places);
  writeJsonFile(join(root,'map-regions.json'),set.regions);
  writeJsonFile(join(root,'filters.json'),set.filters);
  writeJsonFile(join(root,'places-search.json'),set.placeSearch);
  writeJsonFile(join(dir,'index.json'),set.index);
  writeJsonFile(join(root,'profile-slugs.json'),Object.keys(set.details));
  writeDemoImages(root);
  writeMapData(root,set.pins);
  console.log(JSON.stringify({patched:slugs.length,demo:demo.slug,tracks:tracks.size,disciplinesDemo:disciplinesDemo.length,pins:set.pins.pins.length,version:set.pins.version}));
  process.exit(0);
}
if (!values['dry-run']) throw new Error(usage);
const records = readJson(values['dry-run']);
const meta = readJson(values['regions-meta'] ?? join(scripts,'../geo/regions-meta.json'));
const extras = readJson(join(scripts,'fixture-extras.json'));
const set = withIndependence(withDisciplinesDemo(buildFixtures(records,meta,extras,demo,radio),disciplinesDemo));
const out = resolve(values.out ?? join(scripts,'../fixtures'));
const marker = '.nashi-fixtures';
const names = ['map-pins.json','map-regions.json','map-places.json','filters.json','places-search.json','profile-slugs.json'];
const contents = [set.pins,set.regions,set.places,set.filters,set.placeSearch,Object.keys(set.details)];
const palettes = [['#412343','#fec198'],['#233c5c','#d5edb2'],['#194a43','#fadcbc']];
function cover(index) {
  const [bg,fg] = palettes[index];
  const ornaments = [
    '<path d="M60 262L186 60l87 183 58-103 89 172H60Z"/>',
    '<g fill="none" stroke="currentColor" stroke-width="18"><circle cx="139" cy="200" r="66"/><circle cx="240" cy="200" r="66"/><circle cx="341" cy="200" r="66"/></g>',
    '<path d="M40 150c70-85 150 85 220 0s110-18 180 0v33c-70-18-110-85-180 0S110 98 40 183Zm0 70c70-85 150 85 220 0s110-18 180 0v33c-70-18-110-85-180 0S110 168 40 253Z"/>'
  ];
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 400"><rect width="480" height="400" fill="' + bg + '"/><g fill="' + fg + '" color="' + fg + '">' + ornaments[index] + '</g></svg>\n';
}
function writeSet(stage) {
  for (const dir of ['musicians','fragments','audio','img']) mkdirSync(join(stage,dir));
  const writeJson = (path,value) => writeFileSync(join(stage,path),JSON.stringify(value,null,2)+'\n');
  names.forEach((name,i) => writeJson(name,contents[i]));
  writeJson('enrichment-demo.json',demo);
  writeJson('radio-demo.json',radio);
  writeJson('musicians/index.json',set.index);
  for (const [slug,profile] of Object.entries(set.details)) writeJson('musicians/'+slug+'.json',profile);
  for (const [id,fragment] of Object.entries(set.fragments)) writeJson('fragments/'+id+'.json',fragment);
  for (let i=1; i<=6; i++) writeFileSync(join(stage,'audio','clip-0'+i+'.wav'),writeWav(synthClip(i),22050));
  for (let i=1; i<=extras.length; i++) writeFileSync(join(stage,'img','extra-'+i+'.svg'),cover(i-1));
  writeDemoImages(stage);
  writeMapData(stage,set.pins);
  writeFileSync(join(stage,marker),'Built by contracts/scripts/build-fixtures.mjs\n');
}
function generate() {
  mkdirSync(dirname(out),{recursive:true});
  const lock = out + '.lock';
  const fd = openSync(lock,'wx');
  let stage;
  let previous;
  try {
    if (existsSync(out) && !existsSync(join(out,marker)) && readdirSync(out).some(name=>name!=='.gitkeep')) {
      throw new Error('Output directory contains existing files outside this generator: ' + out);
    }
    stage = mkdtempSync(out + '.stage-');
    writeSet(stage);
    if (existsSync(out)) {
      previous = stage + '-previous';
      renameSync(out,previous);
    }
    try {
      renameSync(stage,out);
    } catch (error) {
      if (previous) renameSync(previous,out);
      throw error;
    }
    if (previous) rmSync(previous,{recursive:true,force:true});
  } finally {
    if (stage) rmSync(stage,{recursive:true,force:true});
    closeSync(fd);
    rmSync(lock);
  }
}
generate();
console.log(JSON.stringify({snapshotRecords:records.length,originPins:set.pins.pins.length-extras.length,demoSubmissions:extras.length,pins:set.pins.pins.length,places:set.places.length,regions:set.regions.length,detailedProfiles:Object.keys(set.details).length,fragments:Object.keys(set.fragments).length,version:set.pins.version}));
