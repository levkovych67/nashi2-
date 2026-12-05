// Writes contracts/test-vectors/map-data.json from the reference encoder in lib/map-data.mjs: pins as /map/pins has
// them and the /map/dots and /map/details they make (D-147). The backend's MapDataEncoder and the web's decoder are
// tested against it. Run from the repo root: node contracts/scripts/map-data-vectors.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { encodeMapData } from './lib/map-data.mjs';

const OUT = fileURLToPath(new URL('../test-vectors/map-data.json', import.meta.url));
const thumbBase = 'https://cdn.nashi.example/';

// Two places with two and three pins and one with one; ids out of order, so the encoder has to sort them. Every kind
// of thumbnail (ours, a Deezer one, a Commons one, none), every flag (independenceBorn, D-156, and submitted, D-169, alone and together), several disciplines.
const pins = [
  {id:'6650f0c2a1b2c3d4e5f60731', slug:'oksana-verbytska', name:'Оксана Вербицька', kind:'PERSON',
    thumbUrl:thumbBase + 'artists/6650f0c2a1b2c3d4e5f60731/0-thumb_a96.jpg', hasAudio:false, hasTrack:false,
    lat:49.8412, lon:24.0297, region:'LVIV', placeId:'Q36036', disciplines:['PAINTING'], independenceBorn:true},
  {id:'6650f0c2a1b2c3d4e5f60718', slug:'okean-elzy', name:'Океан Ельзи', kind:'BAND',
    thumbUrl:'https://cdn-images.dzcdn.net/images/artist/2f1c1e0b8b5d4a6f9e3c7d2a1b0c9d8e/96x96-000000-80-0-0.jpg',
    hasAudio:true, hasTrack:true, lat:49.8399, lon:24.0331, region:'LVIV', placeId:'Q36036', disciplines:['MUSIC']},
  {id:'6650f0c2a1b2c3d4e5f60725', slug:'taras-haiovyi', name:'Тарас Гайовий', kind:'PERSON',
    thumbUrl:thumbBase + 'artists/6650f0c2a1b2c3d4e5f60725/e-3f2a_a96.jpg', hasAudio:false, hasTrack:false,
    lat:50.4501, lon:30.5234, region:'KYIV_CITY', placeId:'Q1899', disciplines:['LITERATURE', 'PAINTING']},
  {id:'6650f0c2a1b2c3d4e5f60720', slug:'bohdan-oliinyk', name:'Богдан Олійник', kind:'PERSON', hasAudio:true,
    hasTrack:false, lat:50.4489, lon:30.5271, region:'KYIV_CITY', placeId:'Q1899', disciplines:['DIRECTING', 'ACTING'],
    submitted:true},
  {id:'6650f0c2a1b2c3d4e5f60722', slug:'solomiia-krushelnytska', name:'Соломія Крушельницька', kind:'PERSON',
    thumbUrl:'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Krushelnytska.jpg/400px-Krushelnytska.jpg',
    hasAudio:true, hasTrack:false, lat:50.4612, lon:30.4987, region:'KYIV_CITY', placeId:'Q1899', disciplines:['MUSIC']},
  {id:'6650f0c2a1b2c3d4e5f60740', slug:'maksym-dorosh', name:'Максим Дорош', kind:'PERSON', hasAudio:false,
    hasTrack:false, lat:44.9521, lon:34.1024, region:'CRIMEA', placeId:'Q4365', disciplines:['DIGITAL_MEDIA'],
    independenceBorn:true, submitted:true},
];

const {dots, details} = encodeMapData('7f3a9c1e', pins, thumbBase);
writeFileSync(OUT, JSON.stringify({thumbBase, pins, dots, details}, null, 2) + '\n');
console.log(`wrote ${pins.length} pins to ${OUT}`);
