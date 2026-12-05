import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISCIPLINES, decodeMapData, encodeMapData, independenceBorn, orderPins, selectPins } from '../lib/map-data.mjs';
import { parse } from 'yaml';

const read = path => JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const spec = parse(readFileSync(new URL('../../openapi.yaml',import.meta.url),'utf8'));
const rounded = pin => ({...pin,lat:Math.round(pin.lat*1e4)/1e4,lon:Math.round(pin.lon*1e4)/1e4});
const keyed = pin => JSON.stringify(Object.keys(pin).sort().map(k => [k,pin[k]]));

test('DISCIPLINES is the Discipline enum of the contract, in its order (MapDots refers to them by index)', () => {
  assert.deepEqual(DISCIPLINES,spec.components.schemas.Discipline.enum);
});

test('the test vector is what the reference encoder makes, and decodes back to its pins', () => {
  const {thumbBase,pins,dots,details} = read('../../test-vectors/map-data.json');
  assert.deepEqual(encodeMapData(dots.version,pins,thumbBase),{dots,details});
  assert.deepEqual(decodeMapData(dots,details).map(keyed),orderPins(pins).map(rounded).map(keyed));
  // grouped by place, then by id; deltas from the previous pin
  assert.deepEqual(dots.places,['Q1899','Q36036','Q4365']);
  assert.deepEqual(dots.counts,[3,2,1]);
  assert.equal(dots.lat.length,pins.length);
  assert.ok(details.thumbs.includes('artists/{id}/0-thumb_a96.jpg'));
  assert.ok(details.thumbs.includes(''));
});

test('map-dots.json and map-details.json are the pins of map-pins.json, the same version', () => {
  const pins = read('../../fixtures/map-pins.json');
  const dots = read('../../fixtures/map-dots.json');
  const details = read('../../fixtures/map-details.json');
  assert.equal(dots.version,pins.version);
  assert.equal(details.version,pins.version);
  assert.deepEqual(encodeMapData(pins.version,pins.pins,details.thumbBase),{dots,details});
  assert.deepEqual(decodeMapData(dots,details).map(keyed),orderPins(pins.pins).map(rounded).map(keyed));
});

test('the music part and the rest part (D-154) split the pins: disjoint, together all, each encoded by itself', () => {
  const {thumbBase,pins} = read('../../test-vectors/map-data.json');
  const music = selectPins(pins,{discipline:'MUSIC'});
  const rest = selectPins(pins,{withoutDiscipline:'MUSIC'});
  assert.deepEqual(music.map(p => p.slug).sort(),['okean-elzy','solomiia-krushelnytska']);
  assert.equal(music.length + rest.length,pins.length);
  assert.ok(rest.every(p => !p.disciplines.includes('MUSIC')));
  assert.deepEqual(selectPins(pins),pins);
  const part = encodeMapData('v',rest,thumbBase);
  assert.deepEqual(decodeMapData(part.dots,part.details).map(keyed),orderPins(rest).map(rounded).map(keyed));
  // the painter born in independent Ukraine keeps her bit in her part
  assert.equal(part.dots.flags[part.details.slugs.indexOf('oksana-verbytska')] & 8,8);
});

test('independenceBorn (D-156): from 1991-08-24; a year alone from 1992, a month from 1991-09; no date is not', () => {
  assert.equal(independenceBorn('1991-08-23'),false);
  assert.equal(independenceBorn('1991-08-24'),true);
  assert.equal(independenceBorn('2003-01-01'),true);
  assert.equal(independenceBorn('1991'),false);
  assert.equal(independenceBorn('1992'),true);
  assert.equal(independenceBorn('1991-08'),false);
  assert.equal(independenceBorn('1991-09'),true);
  assert.equal(independenceBorn(null),false);
  assert.equal(independenceBorn(undefined),false);
  assert.equal(independenceBorn('невідомо'),false);
});

test('the fixture pins carry independenceBorn exactly for the profiles born in independent Ukraine', () => {
  const pins = read('../../fixtures/map-pins.json').pins;
  const blue = pins.filter(p => p.independenceBorn).map(p => p.slug).sort();
  assert.ok(blue.length > 0);
  for (const slug of blue) {
    const profile = read(`../../fixtures/musicians/${slug}.json`);
    assert.equal(independenceBorn(profile.dates?.birth),true,slug);
  }
});

test('the fixture pins added by people are submitted (D-169): the demo submissions, and one also born in independence', () => {
  const pins = read('../../fixtures/map-pins.json').pins;
  const extras = read('../fixture-extras.json').map(e => e.name);
  const submitted = pins.filter(p => p.submitted);
  assert.deepEqual(submitted.filter(p => extras.includes(p.name)).length,extras.length);
  assert.ok(submitted.some(p => p.independenceBorn),'one pin is both: yellow wins over light blue');
  assert.ok(pins.some(p => p.independenceBorn && !p.submitted));
  // both bits survive the columns
  const {dots,details} = encodeMapData('v',pins,'https://cdn/');
  const both = details.slugs.indexOf(submitted.find(p => p.independenceBorn).slug);
  assert.equal(dots.flags[both] & 24,24);
});
