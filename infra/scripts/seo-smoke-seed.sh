#!/usr/bin/env bash
# Puts one published musician (slug seo-smoke-band) into the LOCAL Mongo so seo-smoke.sh has a page to look at.
# Safe to run again: the document is upserted by slug. Local stack only (docker compose project nashi-v2); never run
# it against production.
set -euo pipefail
cd "$(dirname "$0")/../.."

js=$(cat <<'JS'
const now = new Date();
const point = { type: 'Point', coordinates: [24.0297, 49.8397] };
const res = db.artists.updateOne(
  { slug: 'seo-smoke-band' },
  {
    $set: {
      slug: 'seo-smoke-band',
      name: 'Smoke Band',
      nameNormalized: 'smoke band',
      kind: 'BAND',
      status: 'PUBLISHED',
      disciplines: ['MUSIC'],
      summary: 'A band that exists only to check the SEO head of a musician page.',
      origin: {
        placeId: 'seo-smoke-lviv',
        placeName: 'Львів',
        region: 'LVIV',
        basis: 'FORMATION',
        precision: 'CITY',
        center: point,
      },
      pin: point,
      likesCount: NumberLong('0'),
      version: NumberLong('0'),
      publishedAt: now,
      updatedAt: now,
    },
  },
  { upsert: true },
);
print('seo-smoke-band: matched ' + res.matchedCount + ', upserted ' + (res.upsertedCount || 0));
JS
)

docker compose -f infra/docker-compose.yml exec -T mongo mongosh nashi_v2 --quiet --eval "$js"
