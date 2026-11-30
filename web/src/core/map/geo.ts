import type { FeatureCollection } from 'geojson'
import { useEffect, useState } from 'react'

export interface Geo {
  regions: FeatureCollection
  outline: FeatureCollection
}

async function fetchJson(url: string): Promise<FeatureCollection> {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return (await res.json()) as FeatureCollection
}

let loading: Promise<Geo> | null = null

/** The region and outline geometry, fetched once from /geo (kept out of the JS bundle). A failed load can be retried. */
export function loadGeo(): Promise<Geo> {
  loading ??= Promise.all([fetchJson('/geo/regions.geojson'), fetchJson('/geo/ukraine-outline.geojson')])
    .then(([regions, outline]) => ({ regions, outline }))
    .catch((e) => {
      loading = null
      throw e
    })
  return loading
}

/** The geometry once it has loaded, `null` until then. */
export function useGeo(): Geo | null {
  const [geo, setGeo] = useState<Geo | null>(null)
  useEffect(() => {
    let live = true
    loadGeo().then((g) => live && setGeo(g), () => {})
    return () => {
      live = false
    }
  }, [])
  return geo
}
