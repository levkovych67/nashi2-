import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DISCIPLINES, decodeMapData, encodeMapData, orderPins } from '../lib/map-data.mjs';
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
