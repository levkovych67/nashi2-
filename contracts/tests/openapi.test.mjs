import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const spec = parse(readFileSync(process.env.OPENAPI_PATH ?? here('../openapi.yaml'), 'utf8'));
const S = spec.components.schemas;
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

function operations() {
  const out = [];
  for (const [path, item] of Object.entries(spec.paths)) {
    for (const m of METHODS) if (item[m]) out.push({ path, method: m, op: item[m] });
  }
  return out;
}
const deref = (o) => (o?.$ref ? deref(o.$ref.slice(2).split('/').reduce((a, k) => a[k], spec)) : o);
const types = (s) => (Array.isArray(s.type) ? s.type : [s.type]);
const nullable = (s) => types(s).includes('null');

test('document is OpenAPI 3.1 with /api/v2 server', () => {
  assert.equal(spec.openapi, '3.1.0');
  assert.equal(spec.servers[0].url, '/api/v2');
});

test('Region enum is the 27 codes of 02-contracts section 2 in contract order', () => {
  assert.deepEqual(S.Region.enum, ['CRIMEA', 'VINNYTSIA', 'VOLYN', 'DNIPROPETROVSK', 'DONETSK', 'ZHYTOMYR',
    'ZAKARPATTIA', 'ZAPORIZHZHIA', 'IVANO_FRANKIVSK', 'KYIV', 'KIROVOHRAD', 'LUHANSK', 'LVIV', 'MYKOLAIV', 'ODESA',
    'POLTAVA', 'RIVNE', 'SUMY', 'TERNOPIL', 'KHARKIV', 'KHERSON', 'KHMELNYTSKYI', 'CHERKASY', 'CHERNIVTSI',
    'CHERNIHIV', 'KYIV_CITY', 'SEVASTOPOL_CITY']);
});

test('all agreed schemas and enums exist', () => {
  const names = ['MapPin', 'MapPinsResponse', 'RegionStat', 'PlaceStat', 'FilterDefinition', 'FilterOption',
    'FilterType', 'MusicianListItem', 'MusicianPage', 'MusicianDetails', 'TextSource', 'Image', 'ImageCredit',
    'Origin', 'LifeDates', 'Materials', 'ClipSummary', 'Work', 'Video', 'Link', 'Fragment', 'LikeRequest',
    'LikeResponse', 'PlaceSuggestion', 'SubmissionRequest', 'SubmissionAccepted', 'PublicConfig', 'Health',
    'Problem', 'FieldError', 'Region', 'MusicianKind', 'OriginBasis', 'PinPrecision', 'AudioSource',
    'LinkPlatform', 'LinkGroup', 'PlaceType', 'WorkType', 'Biography', 'BiographySource', 'MusicProvider',
    'MusicEmbedKind', 'MusicEmbed', 'Project', 'ProductKind', 'Product', 'ArtistStatus', 'ArtistSource',
    'EnrichmentTargetsPage', 'EnrichmentTarget', 'EnrichmentStamp', 'EnrichmentInput', 'BiographyInput', 'ImageInput',
    'LinkInput', 'EnrichmentResult', 'SkippedImage', 'Discipline', 'Gender', 'WorkImage', 'MapDots', 'MapDetails',
    'WikiImportRequest', 'WikiImportStarted', 'WikiImportStatus', 'WikiImportRun', 'UploadPurpose', 'UploadKind',
    'UploadAccepted', 'SubmissionRelation', 'SubmissionProfileRequest', 'SubmissionWorkRequest'];
  for (const n of names) assert.ok(S[n], `missing schema ${n}`);
});

test('enums match 02-contracts section 2', () => {
  assert.deepEqual(S.MusicianKind.enum, ['PERSON', 'BAND']);
  assert.deepEqual(S.OriginBasis.enum, ['BIRTH', 'FORMATION', 'ORIGIN']);
  assert.deepEqual(S.PinPrecision.enum, ['EXACT', 'SETTLEMENT', 'CITY']);
  assert.deepEqual(S.AudioSource.enum, ['UPLOAD', 'DEEZER', 'ITUNES', 'COMMONS']);
  assert.deepEqual(S.MusicProvider.enum, ['SPOTIFY', 'APPLE_MUSIC', 'DEEZER', 'SOUNDCLOUD', 'BANDCAMP']);
  assert.deepEqual(S.MusicEmbedKind.enum, ['ARTIST', 'ALBUM', 'TRACK', 'PLAYLIST']);
  assert.deepEqual(S.ProductKind.enum, ['RELEASE', 'BOOK', 'MERCH', 'TICKETS', 'OTHER']);
  assert.deepEqual(S.LinkGroup.enum, ['MUSIC', 'VIDEO', 'REFERENCE', 'SOCIAL']);
  assert.deepEqual(S.PlaceType.enum, ['CITY', 'TOWN', 'VILLAGE', 'OTHER']);
  assert.deepEqual(S.WorkType.enum, ['ALBUM', 'SINGLE', 'SONG', 'COMPOSITION', 'OTHER', 'PAINTING', 'SCULPTURE',
    'BUILDING', 'BOOK', 'POETRY', 'PLAY', 'FILM', 'ROLE', 'EXHIBITION', 'MEDIA_WORK']);
  // D-136: the order is part of the contract, MapDots.disciplines refers to a discipline by its index
  assert.deepEqual(S.Discipline.enum, ['MUSIC', 'PAINTING', 'SCULPTURE', 'ARCHITECTURE_DESIGN', 'ACTING', 'DIRECTING',
    'LITERATURE', 'DIGITAL_MEDIA']);
  assert.deepEqual(S.Gender.enum, ['FEMALE', 'MALE']);
  assert.deepEqual(S.FilterType.enum, ['MULTI_SELECT', 'SINGLE_SELECT', 'RANGE', 'BOOLEAN']);
  assert.deepEqual(S.LinkPlatform.enum, ['SPOTIFY', 'APPLE_MUSIC', 'DEEZER', 'YOUTUBE_MUSIC', 'SOUNDCLOUD',
    'BANDCAMP', 'YOUTUBE', 'WIKIPEDIA', 'WEBSITE', 'INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'TELEGRAM', 'X', 'OTHER']);
});

test('every operation has an operationId from the agreed list (21, no more, no less)', () => {
  const expected = ['getMapPins', 'getMapDots', 'getMapDetails', 'getMapRegions', 'getMapPlaces', 'getFilters',
    'listMusicians', 'getMusician', 'getFragment', 'addLikes', 'searchPlaces', 'createSubmission', 'getPublicConfig',
    'getHealth', 'listEnrichmentTargets', 'putArtistEnrichment', 'deleteArtistEnrichment', 'startWikiImport',
    'getWikiImport', 'createUpload', 'deleteUpload'];
  const ids = operations().map((o) => o.op.operationId);
  assert.deepEqual([...ids].sort(), [...expected].sort());
  assert.equal(new Set(ids).size, ids.length);
});

test('paths and methods match section 2', () => {
  const got = operations().map((o) => `${o.method.toUpperCase()} ${o.path}`).sort();
  assert.deepEqual(got, [
    'GET /config/public', 'GET /filters', 'GET /health', 'GET /map/pins', 'GET /map/dots', 'GET /map/details',
    'GET /map/places', 'GET /map/regions',
    'GET /musicians', 'GET /musicians/{id}/fragment', 'GET /musicians/{slug}', 'GET /places/search',
    'POST /musicians/{id}/likes', 'POST /submissions', 'POST /uploads', 'DELETE /uploads/{uploadId}',
    'GET /admin/enrichment/artists', 'PUT /admin/enrichment/artists/{id}', 'DELETE /admin/enrichment/artists/{id}',
    'POST /admin/wiki-import', 'GET /admin/wiki-import',
  ].sort());
});

test('every 4xx/5xx response uses application/problem+json with Problem schema (except health 503)', () => {
  let checked = 0;
  for (const { path, method, op } of operations()) {
    for (const [code, resp] of Object.entries(op.responses)) {
      if (!/^[45]/.test(code)) continue;
      if (path === '/health' && code === '503') continue;
      const r = resp.$ref ? spec.components.responses[resp.$ref.split('/').pop()] : resp;
      assert.ok(r, `${method} ${path} ${code} unresolved`);
      const content = r.content;
      assert.deepEqual(Object.keys(content), ['application/problem+json'], `${method} ${path} ${code}`);
      assert.equal(content['application/problem+json'].schema.$ref, '#/components/schemas/Problem');
      checked++;
    }
  }
  assert.ok(checked >= 15, `only ${checked} error responses checked`);
});

test('429 responses document Retry-After header', () => {
  let n = 0;
  for (const { path, method, op } of operations()) {
    const resp = op.responses['429'];
    if (!resp) continue;
    const r = resp.$ref ? spec.components.responses[resp.$ref.split('/').pop()] : resp;
    assert.ok(r.headers?.['Retry-After'], `${method} ${path} 429 lacks Retry-After`);
    n++;
  }
  assert.ok(n >= 2);
});

test('/health 503 returns Health, not Problem', () => {
  const r = spec.paths['/health'].get.responses['503'];
  assert.equal(r.content['application/json'].schema.$ref, '#/components/schemas/Health');
});

test('map/filters endpoints support ETag, Cache-Control and 304', () => {
  for (const p of ['/map/pins', '/map/dots', '/map/details', '/map/regions', '/map/places', '/filters']) {
    const op = spec.paths[p].get;
    assert.ok(op.parameters.map(deref).some((x) => x.name === 'If-None-Match' && x.in === 'header'), `${p} If-None-Match`);
    assert.ok(op.responses['200'].headers.ETag, `${p} ETag`);
    assert.ok(op.responses['200'].headers['Cache-Control'], `${p} Cache-Control`);
    assert.ok(op.responses['304'], `${p} 304`);
  }
});

test('getFragment returns 200 Fragment or 204 and accepts exclude', () => {
  const op = spec.paths['/musicians/{id}/fragment'].get;
  assert.equal(op.responses['200'].content['application/json'].schema.$ref, '#/components/schemas/Fragment');
  assert.ok(op.responses['204']);
  assert.ok(op.parameters.some((p) => p.name === 'exclude' && p.in === 'query' && !p.required));
});

test('listMusicians parameters follow 2.5', () => {
  const ps = Object.fromEntries(spec.paths['/musicians'].get.parameters.map((p) => [p.name, p]));
  assert.deepEqual(Object.keys(ps).sort(), ['discipline', 'page', 'q', 'region', 'size', 'sort']);
  assert.equal(ps.region.schema.type, 'array');
  assert.equal(ps.region.explode, true);
  assert.equal(ps.discipline.schema.type, 'array');
  assert.equal(ps.discipline.schema.items.$ref, '#/components/schemas/Discipline');
  assert.equal(ps.discipline.explode, true);
  assert.equal(ps.q.schema.minLength, 2);
  // RELEVANCE: the order of the search by name (D-175)
  assert.deepEqual(ps.sort.schema.enum, ['NAME', 'LIKES', 'RECENT', 'RELEVANCE']);
  assert.equal(ps.sort.schema.default, 'NAME');
  assert.equal(ps.page.schema.minimum, 0);
  assert.equal(ps.page.schema.default, 0);
  assert.equal(ps.size.schema.minimum, 1);
  assert.equal(ps.size.schema.maximum, 100);
  assert.equal(ps.size.schema.default, 20);
});

test('searchPlaces parameters follow 2.9', () => {
  const ps = Object.fromEntries(spec.paths['/places/search'].get.parameters.map((p) => [p.name, p]));
  assert.equal(ps.q.required, true);
  assert.equal(ps.q.schema.minLength, 2);
  assert.ok(!ps.region.required);
  assert.equal(ps.limit.schema.minimum, 1);
  assert.equal(ps.limit.schema.maximum, 20);
  assert.equal(ps.limit.schema.default, 10);
});

test('MapPin has exactly the fields of 02-contracts 2.1', () => {
  assert.deepEqual(Object.keys(S.MapPin.properties).sort(),
    ['disciplines', 'hasAudio', 'hasTrack', 'id', 'independenceBorn', 'kind', 'lat', 'lon', 'name', 'placeId', 'region',
      'slug', 'submitted', 'thumbUrl'].sort());
  assert.ok(!S.MapPin.required.includes('thumbUrl'));
  // D-156: present (true) only for an artist born in independent Ukraine
  assert.ok(!S.MapPin.required.includes('independenceBorn'));
  assert.equal(S.MapPin.properties.independenceBorn.type, 'boolean');
  // D-169: present (true) only for an artist added by people
  assert.ok(!S.MapPin.required.includes('submitted'));
  assert.equal(S.MapPin.properties.submitted.type, 'boolean');
  assert.ok(S.MapPin.required.includes('hasAudio'));
  assert.ok(S.MapPin.required.includes('hasTrack'));
  assert.ok(S.MapPin.required.includes('disciplines'));
  assert.equal(S.MapPin.properties.hasTrack.type, 'boolean');
  assert.equal(S.MapPin.properties.disciplines.minItems, 1);
  assert.equal(S.MapPin.properties.disciplines.items.$ref, '#/components/schemas/Discipline');
});

test('MapDots and MapDetails are the columns of D-147, every field required', () => {
  const keys = (n) => Object.keys(S[n].properties).sort();
  assert.deepEqual(keys('MapDots'), ['counts', 'disciplines', 'flags', 'lat', 'lon', 'places', 'regions', 'version']);
  assert.deepEqual([...S.MapDots.required].sort(), keys('MapDots'));
  assert.deepEqual(keys('MapDetails'), ['ids', 'names', 'slugs', 'thumbBase', 'thumbs', 'version']);
  assert.deepEqual([...S.MapDetails.required].sort(), keys('MapDetails'));
  const d = S.MapDots.properties;
  for (const f of ['lat', 'lon', 'counts', 'flags']) assert.equal(d[f].items.type, 'integer', `${f} integers`);
  assert.equal(d.regions.items.$ref, '#/components/schemas/Region');
  assert.equal(d.flags.items.maximum, 31);
  assert.equal(spec.paths['/map/dots'].get.responses['200'].content['application/json'].schema.$ref,
    '#/components/schemas/MapDots');
  assert.equal(spec.paths['/map/details'].get.responses['200'].content['application/json'].schema.$ref,
    '#/components/schemas/MapDetails');
});

test('/map/dots and /map/details take the same optional discipline / withoutDiscipline (D-154)', () => {
  for (const p of ['/map/dots', '/map/details']) {
    const op = spec.paths[p].get;
    const ps = Object.fromEntries(op.parameters.map(deref).map((x) => [x.name, x]));
    for (const name of ['discipline', 'withoutDiscipline']) {
      assert.equal(ps[name].in, 'query', `${p} ${name}`);
      assert.ok(!ps[name].required, `${p} ${name} optional`);
      assert.equal(ps[name].schema.$ref, '#/components/schemas/Discipline', `${p} ${name} a Discipline`);
    }
    assert.ok(op.responses['400'], `${p} 400`);
  }
});

test('MapPinsResponse, RegionStat, PlaceStat shapes', () => {
  assert.deepEqual(S.MapPinsResponse.required.sort(), ['pins', 'version']);
  assert.equal(S.RegionStat.properties.center.minItems, 2);
  assert.equal(S.RegionStat.properties.center.maxItems, 2);
  assert.equal(S.RegionStat.properties.bbox.minItems, 4);
  assert.equal(S.RegionStat.properties.bbox.maxItems, 4);
  assert.deepEqual(Object.keys(S.RegionStat.properties).sort(), ['bbox', 'center', 'code', 'count', 'name']);
  assert.deepEqual(Object.keys(S.PlaceStat.properties).sort(),
    ['count', 'lat', 'lon', 'name', 'placeId', 'region', 'type']);
  const regions = spec.paths['/map/regions'].get.responses['200'].content['application/json'].schema;
  assert.equal(regions.minItems, 27);
  assert.equal(regions.maxItems, 27);
});

test('MusicianPage and MusicianListItem fields', () => {
  assert.deepEqual(Object.keys(S.MusicianPage.properties).sort(),
    ['items', 'page', 'size', 'totalItems', 'totalPages']);
  assert.equal(S.MusicianPage.properties.items.items.$ref, '#/components/schemas/MusicianListItem');
  assert.deepEqual(Object.keys(S.MusicianListItem.properties).sort(),
    ['disciplines', 'hasAudio', 'id', 'kind', 'likesCount', 'name', 'placeName', 'publishedAt', 'region', 'slug',
      'thumbUrl']);
  assert.ok(S.MusicianListItem.required.includes('disciplines'));
  assert.equal(S.MusicianListItem.properties.publishedAt.format, 'date-time');
  assert.ok(!S.MusicianListItem.required.includes('publishedAt'));
});

test('MusicianDetails has all fields of 2.6 and getMusician is by slug', () => {
  assert.deepEqual(Object.keys(S.MusicianDetails.properties).sort(), [
    'dates', 'description', 'genres', 'hasAudio', 'id', 'images', 'kind', 'likesCount', 'links', 'materials',
    'name', 'origin', 'slug', 'summary', 'tagline', 'textSource', 'updatedAt', 'youtubeChannelUrl',
    'biography', 'projects', 'products', 'disciplines', 'gender', 'submitted', 'submittedBy'].sort());
  for (const f of ['disciplines', 'gender', 'submitted', 'submittedBy']) {
    assert.ok(S.MusicianDetails.required.includes(f), `${f} required`);
  }
  assert.ok(S.MusicianDetails.properties.gender.anyOf.some((x) => x.type === 'null'), 'gender nullable');
  assert.equal(S.MusicianDetails.properties.submitted.type, 'boolean');
  assert.ok(S.MusicianDetails.properties.submittedBy.anyOf.some((x) => x.type === 'null'), 'submittedBy nullable');
  assert.deepEqual(Object.keys(S.Work.properties).sort(), ['clipId', 'image', 'title', 'type', 'url', 'year']);
  assert.ok(!S.Work.required.includes('image'), 'Work.image optional (the scraper may leave it out)');
  assert.ok(!S.Work.required.includes('clipId'), 'Work.clipId optional (the scraper leaves it out)');
  assert.ok(nullable(S.Work.properties.clipId), 'Work.clipId nullable');
  assert.ok(S.Work.properties.image.anyOf.some((x) => x.type === 'null'), 'Work.image nullable');
  assert.deepEqual(Object.keys(S.WorkImage.properties).sort(), ['credit', 'thumbUrl', 'uploaded', 'url']);
  assert.ok(S.WorkImage.properties.credit.anyOf.some((x) => x.type === 'null'), 'WorkImage.credit null for uploads');
  assert.equal(S.WorkImage.properties.url.pattern, '^https?://', 'local MinIO serves over http');
  const p = spec.paths['/musicians/{slug}'].get.parameters[0];
  assert.equal(p.name, 'slug');
  assert.equal(p.in, 'path');
  assert.deepEqual(Object.keys(S.Materials.properties).sort(), ['clips', 'music', 'videos', 'works']);
  assert.deepEqual(Object.keys(S.ClipSummary.properties).sort(),
    ['clipId', 'durationSec', 'externalUrl', 'source', 'title']);
  assert.deepEqual(Object.keys(S.Origin.properties).sort(),
    ['basis', 'lat', 'lon', 'placeId', 'placeName', 'precision', 'region', 'regionName']);
});

test('enrichment schemas: fields, required lists, nullability and limits', () => {
  const all = (n) => assert.deepEqual([...S[n].required].sort(), Object.keys(S[n].properties).sort(), `${n} required = all`);
  for (const n of ['Biography', 'BiographySource', 'MusicEmbed', 'Project', 'Product']) all(n);
  assert.deepEqual(Object.keys(S.Biography.properties).sort(), ['aiModel', 'license', 'paragraphs', 'sources', 'updatedAt']);
  assert.deepEqual(Object.keys(S.BiographySource.properties).sort(), ['title', 'url']);
  assert.deepEqual(Object.keys(S.MusicEmbed.properties).sort(), ['externalId', 'kind', 'provider', 'title', 'url']);
  assert.deepEqual(Object.keys(S.Project.properties).sort(), ['musicianSlug', 'name', 'role', 'url', 'years']);
  assert.deepEqual(Object.keys(S.Product.properties).sort(), ['kind', 'title', 'url', 'year']);
  const bio = S.Biography.properties;
  assert.equal(bio.paragraphs.minItems, 1);
  assert.equal(bio.paragraphs.maxItems, 30);
  assert.equal(bio.paragraphs.items.minLength, 1);
  assert.equal(bio.paragraphs.items.maxLength, 2000);
  assert.equal(bio.sources.maxItems, 20);
  assert.equal(S.MusicEmbed.properties.externalId.minLength, 1);
  assert.equal(S.MusicEmbed.properties.externalId.maxLength, 200);
  assert.ok(nullable(S.MusicianDetails.properties.biography) || S.MusicianDetails.properties.biography.anyOf?.some((x) => x.type === 'null'),
    'biography nullable');
  assert.ok(S.MusicianDetails.required.includes('biography'));
  for (const f of ['license', 'aiModel']) assert.ok(nullable(bio[f]), `Biography.${f} nullable`);
  for (const f of ['role', 'years', 'url', 'musicianSlug']) assert.ok(nullable(S.Project.properties[f]), `Project.${f} nullable`);
  for (const f of ['year', 'url']) assert.ok(nullable(S.Product.properties[f]), `Product.${f} nullable`);
  assert.ok(nullable(S.MusicEmbed.properties.title), 'MusicEmbed.title nullable');
  const d = S.MusicianDetails.properties;
  for (const [n, p] of [['images', d.images], ['links', d.links], ['projects', d.projects], ['products', d.products],
    ['works', S.Materials.properties.works], ['videos', S.Materials.properties.videos], ['music', S.Materials.properties.music]]) {
    assert.equal(p.maxItems, n === 'works' ? 100 : 20, `${n} maxItems`); // works: D-151
  }
  assert.equal(S.Materials.properties.music.items.$ref, '#/components/schemas/MusicEmbed');
});

test('Fragment fields', () => {
  assert.deepEqual(Object.keys(S.Fragment.properties).sort(), ['attribution', 'clipId', 'durationSec',
    'expiresAt', 'externalUrl', 'fadeInMs', 'fadeOutMs', 'source', 'startSec', 'title', 'url'].sort());
  assert.equal(S.Fragment.properties.startSec.minimum, 0);
});

test('nullable and optional markers follow the contract notes', () => {
  assert.ok(nullable(S.MusicianDetails.properties.textSource) || S.MusicianDetails.properties.textSource.oneOf?.some((x) => x.type === 'null'),
    'textSource nullable');
  const credit = S.Image.properties.credit;
  assert.ok(credit.oneOf?.some((x) => x.type === 'null') || nullable(credit), 'Image.credit nullable');
  assert.ok(nullable(S.ImageCredit.properties.licenseUrl), 'ImageCredit.licenseUrl nullable');
  for (const f of ['author', 'license']) {
    assert.ok(nullable(S.ImageCredit.properties[f]), `ImageCredit.${f} nullable`);
    assert.ok(S.ImageCredit.required.includes(f), `ImageCredit.${f} required`);
  }
  assert.ok(nullable(S.MusicianDetails.properties.summary), 'MusicianDetails.summary nullable');
  assert.ok(S.MusicianDetails.required.includes('summary'), 'MusicianDetails.summary required');
  assert.ok(types(S.MusicianDetails.properties.summary).includes('string'), 'MusicianDetails.summary string');
  assert.ok(nullable(S.Fragment.properties.expiresAt), 'Fragment.expiresAt nullable');
  for (const f of ['birth', 'death', 'activeFrom', 'activeTo']) {
    assert.ok(nullable(deref(S.LifeDates.properties[f])), `LifeDates.${f} nullable`);
  }
  assert.ok(nullable(S.SubmissionRequest.properties.birthPlaceId), 'birthPlaceId nullable');
  assert.ok(nullable(S.SubmissionRequest.properties.wikipediaUrl), 'wikipediaUrl nullable');
  assert.ok(nullable(S.SubmissionRequest.properties.youtubeChannelUrl), 'youtubeChannelUrl nullable');
  assert.ok(nullable(S.PublicConfig.properties.turnstileSiteKey), 'turnstileSiteKey nullable');
  assert.ok(!S.MapPin.required.includes('thumbUrl'));
  assert.ok(!nullable(S.MapPin.properties.hasAudio));
});

test('LikeRequest.count is integer 1..50; LikeResponse has likesCount', () => {
  const c = S.LikeRequest.properties.count;
  assert.equal(c.type, 'integer');
  assert.equal(c.minimum, 1);
  assert.equal(c.maximum, 50);
  assert.deepEqual(S.LikeRequest.required, ['count']);
  assert.deepEqual(S.LikeResponse.required, ['likesCount']);
  const op = spec.paths['/musicians/{id}/likes'].post;
  assert.deepEqual(Object.keys(op.responses).filter((c) => /^[45]/.test(c)).sort(), ['400', '404', '429']);
});

test('SubmissionRequest required = name, kind, originPlaceId, summary, links, consent', () => {
  assert.deepEqual([...S.SubmissionRequest.required].sort(),
    ['consent', 'kind', 'links', 'name', 'originPlaceId', 'summary']);
});

test('SubmissionRequest field constraints follow 2.10', () => {
  const p = S.SubmissionRequest.properties;
  assert.equal(p.name.minLength, 2);
  assert.equal(p.name.maxLength, 100);
  assert.equal(p.summary.minLength, 30);
  assert.equal(p.summary.maxLength, 1000);
  assert.equal(p.genres.maxItems, 5);
  assert.equal(p.genres.items.minLength, 2);
  assert.equal(p.genres.items.maxLength, 40);
  assert.equal(p.links.minItems, 1);
  assert.equal(p.links.maxItems, 10);
  assert.equal(p.contact.maxLength, 200);
  assert.equal(p.links.items.maxLength, 2048);
  assert.equal(p.youtubeChannelUrl.maxLength, 2048);
  assert.equal(p.wikipediaUrl.maxLength, 2048);
  assert.equal(p.originPlaceId.maxLength, 32);
  assert.equal(p.birthPlaceId.maxLength, 32);
  assert.equal(p.consent.const ?? p.consent.enum?.[0], true);
  assert.equal(p.faxNumber.maxLength, 0);
});

test('createSubmission is multipart with data (json) and images (1..5), responds 202', () => {
  const op = spec.paths['/submissions'].post;
  const mp = op.requestBody.content['multipart/form-data'];
  assert.ok(mp);
  assert.equal(mp.schema.deprecated, true, 'the old body is deprecated (D-164)');
  assert.equal(S.SubmissionRequest.deprecated, true);
  const data = mp.schema.properties.data;
  assert.equal(data.contentMediaType, 'application/json');
  assert.equal(data.contentSchema.$ref, '#/components/schemas/SubmissionRequest');
  const images = mp.schema.properties.images;
  assert.equal(images.type, 'array');
  assert.equal(images.minItems, 1);
  assert.equal(images.maxItems, 5);
  assert.equal(images.items.type, 'string');
  assert.equal(images.items.contentMediaType, 'image/*');
  assert.deepEqual(mp.schema.required.sort(), ['data', 'images']);
  assert.ok(op.responses['202']);
  for (const c of ['400', '413', '415', '429', '503']) assert.ok(op.responses[c], `missing ${c}`);
  assert.equal(S.SubmissionAccepted.properties.status.const ?? S.SubmissionAccepted.properties.status.enum[0], 'PENDING');
});

test('Problem schema has RFC 9457 fields, code enum and errors[]', () => {
  const p = S.Problem.properties;
  for (const f of ['type', 'title', 'status', 'detail', 'instance', 'code', 'errors']) assert.ok(p[f], f);
  assert.deepEqual([...p.code.enum].sort(), ['INTERNAL', 'NOT_FOUND', 'PAYLOAD_TOO_LARGE', 'RATE_LIMITED',
    'UNAUTHORIZED', 'UNAVAILABLE', 'UNSUPPORTED_MEDIA_TYPE', 'VALIDATION_FAILED']);
  assert.equal(p.errors.items.$ref, '#/components/schemas/FieldError');
  assert.deepEqual(Object.keys(S.FieldError.properties).sort(), ['field', 'message']);
});

test('PublicConfig and Health shapes', () => {
  assert.deepEqual(Object.keys(S.PublicConfig.properties).sort(),
    ['fragmentSeconds', 'likes', 'map', 'submission', 'turnstileSiteKey']);
  const sub = S.PublicConfig.properties.submission;
  const fields = ['maxImages', 'maxImageMb', 'summaryMin', 'summaryMax', 'maxPhotos', 'maxWorks', 'maxAudio',
    'maxAudioMb', 'maxTotalMb', 'biographyMax', 'profileFlow'];
  assert.deepEqual(Object.keys(sub.properties).sort(), [...fields].sort());
  assert.deepEqual([...sub.required].sort(), [...fields].sort());
  assert.equal(sub.properties.profileFlow.type, 'boolean');
  const example = spec.paths['/config/public'].get.responses['200'].content['application/json'].example.submission;
  assert.deepEqual(example, {maxImages: 5, maxImageMb: 10, summaryMin: 30, summaryMax: 1000, maxPhotos: 4, maxWorks: 12,
    maxAudio: 5, maxAudioMb: 20, maxTotalMb: 150, biographyMax: 6000, profileFlow: false}, 'the defaults of D-161');
  assert.deepEqual(S.Health.properties.status.enum, ['UP', 'DOWN']);
});

test('every response with a JSON example has examples; successful 200s carry examples', () => {
  for (const { path, method, op } of operations()) {
    const r = op.responses['200'] ?? op.responses['201'] ?? op.responses['202'];
    if (!r) {
      assert.deepEqual(Object.keys(op.responses).filter((c) => /^2/.test(c)), ['204'], `${method} ${path} success`);
      continue;
    }
    const mt = r.content?.['application/json'];
    assert.ok(mt.example !== undefined || mt.examples, `${method} ${path} has no example`);
  }
});

test('test vectors: links.json covers every LinkPlatform at least twice and specific cases', () => {
  const links = JSON.parse(readFileSync(here('../test-vectors/links.json'), 'utf8'));
  assert.ok(links.length >= 30);
  const counts = {};
  for (const l of links) {
    assert.ok(S.LinkPlatform.enum.includes(l.platform), `unknown platform ${l.platform}`);
    assert.equal(typeof l.url, 'string');
    counts[l.platform] = (counts[l.platform] ?? 0) + 1;
  }
  for (const p of S.LinkPlatform.enum) assert.ok((counts[p] ?? 0) >= 2, `${p} has < 2 rows`);
  const find = (needle) => links.find((l) => l.url.includes(needle));
  assert.equal(find('music.youtube.com').platform, 'YOUTUBE_MUSIC');
  assert.equal(find('youtu.be').platform, 'YOUTUBE');
  assert.equal(find('uk.m.wikipedia.org').platform, 'WIKIPEDIA');
  assert.equal(find('t.me').platform, 'TELEGRAM');
  assert.equal(find('x.com').platform, 'X');
  assert.equal(find('twitter.com').platform, 'X');
  assert.equal(find('mailto:').platform, 'OTHER');
  assert.ok(links.some((l) => l.platform === 'WEBSITE'));
});

test('test vectors: names.json is an array', () => {
  assert.ok(Array.isArray(JSON.parse(readFileSync(here('../test-vectors/names.json'), 'utf8'))));
});

test('origin, placeName and region are required but nullable (musician outside Ukraine)', () => {
  const anyNull = (x) => x.anyOf?.some((y) => y.type === 'null');
  assert.ok(S.MusicianDetails.required.includes('origin'));
  assert.ok(anyNull(S.MusicianDetails.properties.origin), 'origin nullable');
  assert.ok(S.MusicianDetails.properties.origin.anyOf.some((y) => y.$ref === '#/components/schemas/Origin'));
  assert.ok(S.MusicianListItem.required.includes('placeName'));
  assert.ok(nullable(S.MusicianListItem.properties.placeName), 'placeName nullable');
  assert.ok(S.MusicianListItem.required.includes('region'));
  assert.ok(anyNull(S.MusicianListItem.properties.region), 'region nullable');
  assert.ok(S.MusicianListItem.properties.region.anyOf.some((y) => y.$ref === '#/components/schemas/Region'));
});

const ADMIN_OPS = ['listEnrichmentTargets', 'putArtistEnrichment', 'deleteArtistEnrichment', 'startWikiImport',
  'getWikiImport'];

test('admin operations need the adminToken bearer scheme; public ones stay open', () => {
  const scheme = spec.components.securitySchemes.adminToken;
  assert.deepEqual({ type: scheme.type, scheme: scheme.scheme }, { type: 'http', scheme: 'bearer' });
  assert.deepEqual(spec.security, []);
  assert.ok(spec.tags.some((t) => t.name === 'admin' && t.description), 'admin tag');
  for (const { path, method, op } of operations()) {
    if (ADMIN_OPS.includes(op.operationId)) {
      assert.ok(path.startsWith('/admin/'), `${op.operationId} under /admin`);
      assert.deepEqual(op.security, [{ adminToken: [] }], `${op.operationId} security`);
      assert.deepEqual(op.tags, ['admin']);
      for (const c of ['401', '404']) assert.ok(op.responses[c], `${op.operationId} ${c}`);
    } else {
      assert.equal(op.security, undefined, `${method} ${path} must not need a token`);
    }
  }
  const unauthorized = spec.components.responses.Unauthorized;
  assert.ok(unauthorized.headers['WWW-Authenticate']);
  assert.equal(unauthorized.content['application/problem+json'].schema.$ref, '#/components/schemas/Problem');
});

test('admin operations: paging, bodies and responses', () => {
  const list = spec.paths['/admin/enrichment/artists'].get;
  const ps = Object.fromEntries(list.parameters.map((p) => [p.name, p]));
  assert.deepEqual(Object.keys(ps).sort(), ['page', 'size']);
  assert.equal(ps.page.schema.minimum, 0);
  assert.equal(ps.page.schema.default, 0);
  assert.equal(ps.size.schema.minimum, 1);
  assert.equal(ps.size.schema.maximum, 1000);
  assert.equal(ps.size.schema.default, 500);
  assert.equal(list.responses['200'].content['application/json'].schema.$ref, '#/components/schemas/EnrichmentTargetsPage');
  const put = spec.paths['/admin/enrichment/artists/{id}'].put;
  assert.equal(put.requestBody.required, true);
  assert.equal(put.requestBody.content['application/json'].schema.$ref, '#/components/schemas/EnrichmentInput');
  assert.equal(put.responses['200'].content['application/json'].schema.$ref, '#/components/schemas/EnrichmentResult');
  assert.ok(put.responses['400']);
  const del = spec.paths['/admin/enrichment/artists/{id}'].delete;
  assert.ok(del.responses['204']);
  assert.equal(del.responses['204'].content, undefined);
  for (const op of [put, del]) assert.equal(deref(op.parameters[0]).name, 'id');
});

test('admin schemas: fields, required lists, nullability and limits', () => {
  const all = (n) => assert.deepEqual([...S[n].required].sort(), Object.keys(S[n].properties).sort(), `${n} required = all`);
  const keys = (n) => Object.keys(S[n].properties).sort();
  for (const n of ['EnrichmentTargetsPage', 'EnrichmentTarget', 'EnrichmentStamp', 'EnrichmentInput', 'BiographyInput',
    'ImageInput', 'LinkInput', 'EnrichmentResult', 'SkippedImage']) all(n);
  assert.deepEqual(keys('EnrichmentTargetsPage'), ['items', 'page', 'size', 'total']);
  assert.deepEqual(keys('EnrichmentTarget'), ['dates', 'disciplines', 'enrichment', 'id', 'kind', 'links', 'name',
    'placeName', 'slug', 'source', 'status', 'wikiTitle', 'wikidataId', 'youtubeChannelUrl']);
  assert.deepEqual(keys('EnrichmentStamp'), ['contentHash', 'updatedAt']);
  assert.deepEqual(keys('EnrichmentInput'), ['aiModel', 'biography', 'contentHash', 'images', 'links', 'music',
    'products', 'projects', 'videos', 'works']);
  assert.deepEqual(keys('BiographyInput'), ['license', 'paragraphs', 'sources']);
  assert.deepEqual(keys('ImageInput'), ['alt', 'credit', 'store', 'thumbUrl', 'url']);
  assert.deepEqual(keys('LinkInput'), ['platform', 'url']);
  assert.deepEqual(keys('EnrichmentResult'), ['artistId', 'linkedImages', 'skippedImages', 'slug', 'storedImages',
    'updatedAt']);
  assert.deepEqual(keys('SkippedImage'), ['reason', 'url']);
  assert.deepEqual(S.ArtistStatus.enum, ['PUBLISHED', 'HIDDEN']);
  assert.deepEqual(S.ArtistSource.enum, ['WIKIPEDIA', 'SUBMISSION', 'V1_MIGRATION']);
  assert.deepEqual(S.SkippedImage.properties.reason.enum, ['NOT_FREE_LICENSE', 'HOST_NOT_ALLOWED', 'TOO_LARGE',
    'NOT_AN_IMAGE', 'DOWNLOAD_FAILED']);

  const t = S.EnrichmentTarget.properties;
  for (const f of ['wikidataId', 'wikiTitle', 'placeName', 'youtubeChannelUrl']) assert.ok(nullable(t[f]), `EnrichmentTarget.${f} nullable`);
  assert.ok(t.enrichment.anyOf.some((x) => x.type === 'null'), 'EnrichmentTarget.enrichment nullable');
  assert.ok(t.enrichment.anyOf.some((x) => x.$ref === '#/components/schemas/EnrichmentStamp'));
  assert.equal(t.links.items.$ref, '#/components/schemas/Link');

  const i = S.EnrichmentInput.properties;
  assert.equal(i.contentHash.pattern, '^[0-9a-f]{64}$');
  assert.ok(nullable(i.aiModel), 'aiModel nullable');
  assert.ok(i.biography.anyOf.some((x) => x.type === 'null'), 'biography nullable');
  const items = { images: 'ImageInput', works: 'Work', videos: 'Video', music: 'MusicEmbed', projects: 'Project',
    products: 'Product', links: 'LinkInput' };
  for (const [f, ref] of Object.entries(items)) {
    assert.equal(i[f].maxItems, f === 'works' ? 100 : 20, `${f} maxItems`); // works: D-151
    assert.equal(i[f].items.$ref, `#/components/schemas/${ref}`, `${f} items`);
  }
  const b = S.BiographyInput.properties;
  assert.equal(b.paragraphs.minItems, 1);
  assert.equal(b.paragraphs.maxItems, 30);
  assert.equal(b.paragraphs.items.maxLength, 2000);
  assert.equal(b.sources.maxItems, 20);
  assert.ok(nullable(b.license));
  const img = S.ImageInput.properties;
  assert.equal(img.url.pattern, '^https://');
  assert.ok(nullable(img.thumbUrl));
  assert.equal(img.alt.maxLength, 200);
  assert.equal(img.credit.$ref, '#/components/schemas/ImageCredit');
  assert.equal(img.store.type, 'boolean');
  assert.equal(S.LinkInput.properties.platform.$ref, '#/components/schemas/LinkPlatform');
});

test('the Wikipedia import of a discipline (D-136, D-150): request, started, status', () => {
  const post = spec.paths['/admin/wiki-import'].post;
  assert.equal(post.requestBody.required, true);
  assert.equal(post.requestBody.content['application/json'].schema.$ref, '#/components/schemas/WikiImportRequest');
  assert.equal(post.responses['202'].content['application/json'].schema.$ref, '#/components/schemas/WikiImportStarted');
  assert.ok(post.responses['400']);
  const get = spec.paths['/admin/wiki-import'].get;
  assert.equal(get.responses['200'].content['application/json'].schema.$ref, '#/components/schemas/WikiImportStatus');
  const r = S.WikiImportRequest.properties.disciplines;
  assert.equal(r.minItems, 1);
  assert.equal(r.items.$ref, '#/components/schemas/Discipline');
  assert.deepEqual([...S.WikiImportRun.required].sort(), ['finishedAt', 'report', 'startedAt', 'status', 'summary']);
  assert.ok(S.WikiImportStatus.properties.lastRun.anyOf.some((x) => x.type === 'null'), 'lastRun nullable');
});

test('uploads (D-160…D-163, D-167): one file with its purpose, 201 UploadAccepted; DELETE is always 204', () => {
  const op = spec.paths['/uploads'].post;
  const mp = op.requestBody.content['multipart/form-data'];
  assert.deepEqual([...mp.schema.required].sort(), ['file', 'purpose']);
  assert.equal(mp.schema.properties.file.type, 'string');
  assert.equal(mp.schema.properties.purpose.$ref, '#/components/schemas/UploadPurpose');
  assert.deepEqual(Object.keys(op.responses).sort(), ['201', '400', '413', '415', '429', '503']);
  assert.equal(op.responses['201'].content['application/json'].schema.$ref, '#/components/schemas/UploadAccepted');
  assert.deepEqual(S.UploadPurpose.enum, ['PORTRAIT', 'PHOTO', 'WORK_IMAGE', 'WORK_AUDIO']);
  assert.deepEqual(S.UploadKind.enum, ['IMAGE', 'AUDIO']);
  const a = S.UploadAccepted;
  assert.deepEqual([...a.required].sort(), Object.keys(a.properties).sort(), 'UploadAccepted: every field required');
  assert.deepEqual(Object.keys(a.properties).sort(),
    ['bytes', 'durationSec', 'expiresAt', 'height', 'kind', 'titleHint', 'uploadId', 'width']);
  for (const f of ['width', 'height', 'durationSec', 'titleHint']) assert.ok(nullable(a.properties[f]), `${f} nullable`);
  assert.equal(a.properties.uploadId.pattern, '^[A-Za-z0-9_-]{22}$');
  const del = spec.paths['/uploads/{uploadId}'].delete;
  assert.deepEqual(Object.keys(del.responses), ['204']);
  assert.equal(del.parameters[0].name, 'uploadId');
  assert.equal(del.parameters[0].in, 'path');
});

test('createSubmission also takes SubmissionProfileRequest as JSON (D-164) with the fields of D-159', () => {
  const op = spec.paths['/submissions'].post;
  assert.deepEqual(Object.keys(op.requestBody.content).sort(), ['application/json', 'multipart/form-data']);
  assert.equal(op.requestBody.content['application/json'].schema.$ref, '#/components/schemas/SubmissionProfileRequest');
  const r = S.SubmissionProfileRequest;
  assert.deepEqual(Object.keys(r.properties).sort(), ['biography', 'birthPlaceId', 'birthYear', 'consentPublish',
    'consentVersion', 'contactEmail', 'disciplines', 'faxNumber', 'genres', 'kind', 'links', 'name', 'originPlaceId',
    'photoUploadIds', 'portraitUploadId', 'relation', 'rightsConfirmed', 'summary', 'works', 'wikipediaUrl',
    'youtubeChannelUrl'].sort());
  assert.deepEqual([...r.required].sort(), ['consentPublish', 'consentVersion', 'contactEmail', 'disciplines', 'kind',
    'links', 'name', 'originPlaceId', 'portraitUploadId', 'relation', 'rightsConfirmed', 'summary', 'works']);
  const p = r.properties;
  assert.deepEqual([p.disciplines.minItems, p.disciplines.maxItems, p.disciplines.uniqueItems], [1, 3, true]);
  assert.deepEqual([p.name.minLength, p.name.maxLength], [2, 100]);
  assert.deepEqual([p.summary.minLength, p.summary.maxLength], [30, 1000]);
  assert.equal(p.biography.maxLength, 6000);
  assert.equal(p.birthYear.minimum, 1900);
  assert.equal(p.photoUploadIds.maxItems, 4);
  assert.deepEqual([p.works.minItems, p.works.maxItems], [1, 12]);
  assert.deepEqual([p.links.minItems, p.links.maxItems, p.links.items.maxLength], [1, 10, 2048]);
  assert.equal(p.contactEmail.maxLength, 200);
  for (const f of ['consentPublish', 'rightsConfirmed']) assert.equal(p[f].const, true, f);
  assert.equal(p.faxNumber.maxLength, 0);
  for (const f of ['birthPlaceId', 'birthYear', 'biography', 'youtubeChannelUrl', 'wikipediaUrl']) {
    assert.ok(nullable(p[f]), `${f} nullable`);
  }
  assert.deepEqual(S.SubmissionRelation.enum, ['SELF', 'OTHER']);
  const w = S.SubmissionWorkRequest;
  assert.deepEqual([...w.required].sort(), ['title', 'type']);
  assert.deepEqual(Object.keys(w.properties).sort(), ['description', 'title', 'type', 'uploadId', 'url', 'year']);
  assert.deepEqual([w.properties.title.minLength, w.properties.title.maxLength], [1, 200]);
  assert.equal(w.properties.year.minimum, 1800);
  assert.equal(w.properties.description.maxLength, 300);
});
