import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import type { MapRef } from 'react-map-gl/maplibre'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { listedMusician, useFilters, useMapPlaces, useMapRegions, usePublicConfig } from '../../api/queries'
import type { components } from '../../api/types.gen'
import { useFragmentPlayer } from '../../core/audio/useFragmentPlayer'
import { useDesign } from '../../core/design/config'
import { activeFilterCount, applyFilters } from '../../core/filters/filterState'
import { useCopy } from '../../core/i18n/copy'
import { loadErrorKey } from '../../core/i18n/loadError'
import type { AggregationMode, BBox, MapItem } from '../../core/map/aggregation'
import { expandBBox, placeAvatars } from '../../core/map/avatars'
import { clusterCamera, placeCamera, regionsCamera, ukraineCamera, type CameraMove } from '../../core/map/camera'
import { dotScale } from '../../core/map/dots'
import { readMapMemory, saveMapMemory } from '../../core/map/mapMemory'
import { useMapData } from '../../core/map/useMapData'
import { useMapModel } from '../../core/map/useMapModel'
import { useRadio } from '../../core/radio/useRadio'
import { useToast } from '../layout/Toast'
import { disciplineToggleMessage } from '../../core/filters/disciplineMessage'
import type { PreviewTarget } from '../musician/MusicianPreview'
import { regionFillOpacity } from './fill'
import type { MarkerHandlers } from './MapMarkers'
import type { Viewport } from './MapView'
import { capMarkers, clusterNames, isUnsplittableStack, itemKey, MAX_DOM_MARKERS, stackPins } from './markers'
import { readPinMetrics } from './pinMetrics'
import { createPointIndex } from './pointIndex'
import { readMuted, writeMuted } from './soundPref'
import { MAX_ZOOM, moveCamera, prefersReducedMotion } from './viewport'

type MapPin = components['schemas']['MapPin']
type RegionStat = components['schemas']['RegionStat']

export interface StackSheet { title: string; pins: MapPin[] }

export interface MapHandlers extends MarkerHandlers {
  onViewport(viewport: Viewport): void
  /** Fits the regions; a single region opens at least at its place level. */
  openRegions(regions: RegionStat[], animate: boolean): void
  closeSheets(): void
  /** «Показати на карті» from the profile window: brings the pin to the middle of the map, close enough to stand alone. */
  showPin(pin: MapPin): void
  /** 📍 of the random music's player: flies to the pin at zoom 15, where it stands alone; no profile opens (D-100). */
  showOnMap(pin: MapPin): void
  /** ▶ / ⏭: a random musician with a track among the filtered pins; muted, it turns the sound on first (D-97). */
  playRadio(): void
  /** × of the player: stops the random music. */
  closeRadio(): void
  backToUkraine(): void
  /**
   * Writes the region and type-of-artist filters (?region=, ?discipline=, D-145). When the regions change the camera
   * moves to the chosen ones, or back to all of Ukraine; a change of disciplines alone leaves it where it is.
   */
  applyRegions(codes: string[], disciplines?: string[]): void
  /**
   * A button of the artist types at the bottom of the map (map.discipline-bar, D-153): turns its discipline on or off in
   * ?discipline=, the selection «Тип митця» writes too, and says what changed (D-155). The regions and the camera stay
   * as they are.
   */
  toggleDiscipline(discipline: string): void
  toggleSound(): void
  /**
   * A tap on the dots (DOTS_PIN) eases toward it at any zoom (D-93, D-106): two zooms closer, at least half a zoom past
   * the place threshold, where its pins have room to flow out of their dots.
   */
  onDots(lngLat: [lon: number, lat: number]): void
  /** Loads the map data that failed to load again. */
  retryLoad(): void
}

// close enough that the musician's pin stands out of any cluster
const PIN_ZOOM = 16
/** A tap on the dots lands this far past the place threshold: the pins are out, the city still fits (D-93). */
const DOTS_ZOOM_STEP = 0.5
/** From there on, a tap on a dot brings it this many zooms closer (D-106). */
const DOTS_ZOOM_IN = 2
const DOTS_EASE_MS = 800
/** Pins this far past the edge of the screen are placed too: a small pan does not make the edge flicker (D-106). */
const AVATAR_MARGIN_PX = 64
/** 📍 of the random music: close, outside the clusters (the pins of a place are at least 150 m apart, D-100). */
const RADIO_PIN_ZOOM = 15
const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }
const WORLD: BBox = [-180, -85, 180, 85]
const NO_MARKERS = { items: [] as MapItem[], capped: false }

/** A musician opened by its slug: what a loaded list (e.g. «Останні») knows of it shows while the details load. */
function slugTarget(client: ReturnType<typeof useQueryClient>, slug: string): PreviewTarget {
  const listed = listedMusician(client, slug)
  return listed ? { slug, name: listed.name, kind: listed.kind, thumbUrl: listed.thumbUrl } : { slug }
}

const sameViewport = (a: Viewport | null, b: Viewport) =>
  a !== null && a.zoom === b.zoom && a.bbox.every((v, i) => v === b.bbox[i]) && a.center.every((v, i) => v === b.center[i])

/**
 * State and actions of the map screen: what to draw (level, markers, names, fill, sheets) and stable handlers for
 * camera moves, pins and sheets. The handlers never change identity, so memoized markers do not re-render; they
 * read the latest state from a ref.
 */
/** How long after the pins arrive the random music prepares its first musician (D-119): the map's own requests first. */
const RADIO_PREPARE_DELAY_MS = 1500

export function useMapController() {
  const t = useCopy()
  const mode = useDesign().variant('map.aggregation') as AggregationMode
  // indexes exist as soon as the server counts do; the pins query may still be loading
  const { indexes, filters, setFilters, loading, error, retry } = useMapModel()
  const loadError = error ? loadErrorKey(error) : null
  const { state: audio, previewId: tapPreview, gesture, pointerEnter, pointerLeave, stop } = useFragmentPlayer()
  const toast = useToast()
  // the dots come first, the named pins after them (D-147)
  const { pins, points } = useMapData()
  const places = useMapPlaces().data
  const regions = useMapRegions().data
  const filtersQuery = useFilters()
  const filtersReady = filtersQuery.isSuccess
  const filterDefs = filtersQuery.data
  const mapConfig = usePublicConfig().data?.map
  const regionMaxZoom = mapConfig?.regionMaxZoom
  const placeMaxZoom = mapConfig?.placeMaxZoom

  const queryClient = useQueryClient()
  const location = useLocation()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  // Back to this history entry (or a reload): the camera and preview it had, unless ?musician= asks for a musician.
  const [restored] = useState(() => (searchParams.has('musician') ? null : readMapMemory(location.key)))
  const initialCamera = useMemo(() => (restored ? { center: restored.center, zoom: restored.zoom } : null), [restored])

  const mapRef = useRef<MapRef>(null)
  const [viewport, setViewport] = useState<Viewport | null>(null)
  const [stack, setStack] = useState<StackSheet | null>(null)
  // a restored preview opens without playing, like a mouse click
  const [mousePreview, setMousePreview] = useState<string | null>(restored?.previewId ?? null)
  // A musician opened by its slug without a pin on the map (most of the newest have no place yet): the window opens
  // where the map is.
  const [slugPreview, setSlugPreview] = useState<PreviewTarget | null>(() =>
    restored?.previewSlug ? slugTarget(queryClient, restored.previewSlug) : null,
  )
  const [muted, setMuted] = useState(readMuted)
  const radio = useRadio({
    onEmpty: () => toast.show(t('radio.empty')),
    onError: (problem) => toast.show(t(loadErrorKey(problem))),
  })
  const radioPin = radio.state.status === 'closed' ? null : radio.state.pin

  const [pinMetrics] = useState(readPinMetrics)
  const dots = mode === 'DOTS_PIN'
  const previewId = mousePreview ?? tapPreview
  // the pin of a playing fragment, else the musician of the random music (the same ring, D-100)
  const playingId = audio.status === 'playing' ? audio.musicianId : (radioPin?.id ?? null)

  const level = indexes && viewport ? indexes.level(viewport.zoom) : null
  const { items, capped } = useMemo(() => {
    if (!indexes || !viewport) return NO_MARKERS
    if (!dots) return capMarkers(indexes.items(viewport.bbox, viewport.zoom))
    // DOTS_PIN (D-105, D-106): the pins that have room are avatars, the rest stay dots; no clusters, no numbers. Only
    // when the camera has come to rest (the viewport report), never during a gesture.
    const { bbox, zoom } = viewport
    const candidates = indexes.items(expandBBox(bbox, AVATAR_MARGIN_PX, zoom), zoom)
    if (candidates.length === 0) return NO_MARKERS
    const byId = new Map(candidates.flatMap((i) => (i.kind === 'pin' ? [[i.pin.id, i] as const] : [])))
    const avatars = placeAvatars([...byId.values()].map((i) => i.pin), bbox, zoom, {
      footprintPx: pinMetrics.footprint,
      marginPx: AVATAR_MARGIN_PX,
      always: [previewId, playingId],
      max: MAX_DOM_MARKERS,
    })
    return { items: avatars.map((p) => byId.get(p.id)!), capped: avatars.length >= MAX_DOM_MARKERS }
  }, [indexes, viewport, dots, pinMetrics, previewId, playingId])
  useEffect(() => {
    if (capped && import.meta.env.DEV) console.warn(`[map] over ${MAX_DOM_MARKERS} markers in view: showing ${dots ? 'the first avatars' : 'clusters only'}`)
  }, [capped])

  const placeName = useMemo(() => new Map(places?.map((p) => [p.placeId, p.name])), [places])
  const pinById = useMemo(() => new Map(pins?.map((p) => [p.id, p])), [pins])
  const visiblePins = useMemo(() => (pins ? applyFilters(pins, filters) : []), [pins, filters])
  const visiblePoints = useMemo(() => (points ? applyFilters(points, filters) : []), [points, filters])
  // One press, at once (D-119): once the pins are there, a moment after the map has what it needs, one musician of the
  // random music is prepared ahead (its profile in the cache); filters that change the pool prepare again.
  const { prepare: prepareRadio } = radio
  const radioClosed = radio.state.status === 'closed'
  useEffect(() => {
    if (!radioClosed || visiblePins.length === 0) return
    const timer = setTimeout(() => prepareRadio(visiblePins), RADIO_PREPARE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [prepareRadio, visiblePins, radioClosed])
  const placeIndex = useMemo(() => createPointIndex(places ?? []), [places])
  const pinIndex = useMemo(() => createPointIndex(visiblePins), [visiblePins])
  // clusters are built at the integer zoom, so their names are too
  const clusterZoom = Math.floor(viewport?.zoom ?? 0)
  const names = useMemo(
    () => clusterNames(items, placeIndex, pinIndex, placeName, clusterZoom),
    [items, placeIndex, pinIndex, placeName, clusterZoom],
  )

  // Choropleth shades every region by its count, also those outside the viewport, hence the whole world.
  const choropleth = mode === 'CHOROPLETH_PLACE_PIN' && level === 'REGION'
  const fillOpacity = useMemo(() => {
    const counts: Record<string, number> = {}
    if (choropleth && indexes) {
      for (const item of indexes.items(WORLD, 0)) if (item.kind === 'region') counts[item.code] = item.count
    }
    return regionFillOpacity(counts, filters.region ?? [], choropleth)
  }, [choropleth, indexes, filters.region])

  const previewPin = previewId ? pinById.get(previewId) : undefined

  // while the random music plays, the fragments keep quiet (they would play over it), as when muted
  const radioOn = radio.state.status !== 'closed'
  const latest = useRef({ indexes, viewport, regions, filters, setFilters, regionMaxZoom, placeMaxZoom, names, visiblePins, t, tapPreview, gesture, pointerEnter, pointerLeave, stop, muted, radioOn, radio, blocked: false, retry, showToast: toast.show })
  useLayoutEffect(() => {
    latest.current = { indexes, viewport, regions, filters, setFilters, regionMaxZoom, placeMaxZoom, names, visiblePins, t, tapPreview, gesture, pointerEnter, pointerLeave, stop, muted, radioOn, radio, blocked: audio.status === 'blocked', retry, showToast: toast.show }
  })

  const handlers = useMemo<MapHandlers>(() => {
    const now = () => latest.current
    const camera = (move: CameraMove, minZoom?: number) => {
      if (mapRef.current) moveCamera(mapRef.current, move, minZoom)
    }
    const openRegions = (selected: RegionStat[], animate: boolean) => {
      const move = regionsCamera(selected, NO_INSETS, !animate || prefersReducedMotion())
      camera(move, selected.length === 1 ? now().regionMaxZoom : undefined)
    }
    const closeSheets = () => {
      setStack(null)
      setMousePreview(null)
      setSlugPreview(null)
      const { tapPreview: open, gesture: send } = now()
      if (open) send({ type: 'closePreview', musicianId: open })
    }
    return {
      // the same camera reported again (a jump to where the map already is) is not a change
      onViewport: (next) => setViewport((prev) => (sameViewport(prev, next) ? prev : next)),
      openRegions,
      closeSheets,
      showPin(pin) {
        camera({ ...placeCamera(pin.lon, pin.lat, prefersReducedMotion()), zoom: PIN_ZOOM })
      },
      showOnMap(pin) {
        camera({ ...placeCamera(pin.lon, pin.lat, prefersReducedMotion()), zoom: RADIO_PIN_ZOOM })
      },
      playRadio() {
        const { muted: wasMuted, stop: stopFragment, radio: music, visiblePins: visible } = now()
        if (wasMuted) {
          setMuted(false)
          writeMuted(false)
        }
        stopFragment()
        music.next(visible)
      },
      closeRadio: () => now().radio.close(),
      onRegion(item) {
        const region = now().regions?.find((r) => r.code === item.code)
        if (region) openRegions([region], true)
      },
      onPlace(item) {
        camera(placeCamera(item.lon, item.lat, prefersReducedMotion()))
      },
      onCluster(item) {
        const { indexes: idx, viewport: view, names: named, visiblePins: visible, t: copy } = now()
        if (!idx || !view) return
        const expansion = idx.expansionZoom(item)
        if (isUnsplittableStack(item, expansion, view.zoom)) {
          const title = copy('cluster.ariaLabel', { name: named.get(itemKey(item)) ?? '', count: item.count })
          setStack({ title, pins: stackPins(visible, item.lon, item.lat, item.count) })
          return
        }
        camera(clusterCamera(item.lon, item.lat, expansion, prefersReducedMotion()))
      },
      onPin(pin, input) {
        setStack(null)
        setSlugPreview(null)
        if (input === 'mouse') {
          // a mouse already plays the fragment on hover; its click only opens the preview
          setMousePreview(pin.id)
          return
        }
        if (now().muted || now().radioOn) {
          setMousePreview(pin.id)
          return
        }
        setMousePreview(null)
        now().gesture({ type: 'tap', musicianId: pin.id })
      },
      onHoverStart(id) {
        if (!now().muted && !now().radioOn) now().pointerEnter(id)
      },
      onHoverEnd: (id) => now().pointerLeave(id),
      backToUkraine() {
        closeSheets()
        const { filters: current, setFilters: write } = now()
        if (current.region?.length) write({ ...current, region: [] })
        camera(ukraineCamera(NO_INSETS, prefersReducedMotion()))
      },
      applyRegions(codes, disciplines) {
        const { filters: current, setFilters: write, regions: all } = now()
        write({ ...current, region: codes, ...(disciplines ? { discipline: disciplines } : {}) })
        const before = current.region ?? []
        if (disciplines && before.length === codes.length && before.every((c) => codes.includes(c))) return
        const selected = all?.filter((r) => codes.includes(r.code)) ?? []
        if (selected.length > 0) openRegions(selected, true)
        else camera(ukraineCamera(NO_INSETS, prefersReducedMotion()))
      },
      toggleDiscipline(discipline) {
        const { filters: current, setFilters: write, showToast, t: copy } = now()
        const on = current.discipline ?? []
        write({ ...current, discipline: on.includes(discipline) ? on.filter((d) => d !== discipline) : [...on, discipline] })
        // D-155: what changed, just above the buttons
        showToast(disciplineToggleMessage(on, discipline, copy))
      },
      toggleSound() {
        const { muted: wasMuted, blocked, stop: stopAudio } = now()
        if (blocked && !wasMuted) {
          // the press itself is the gesture that lets the browser play; clear the blocked state
          stopAudio()
          return
        }
        setMuted(!wasMuted)
        writeMuted(!wasMuted)
        if (!wasMuted) {
          stopAudio()
          now().radio.close() // muting also stops and closes the random music (D-96)
        }
      },
      onDots(center) {
        closeSheets()
        const { placeMaxZoom: threshold, viewport: view } = now()
        if (threshold === undefined) return
        const zoom = Math.min(MAX_ZOOM, Math.max((view?.zoom ?? 0) + DOTS_ZOOM_IN, threshold + DOTS_ZOOM_STEP))
        mapRef.current?.easeTo({ center, zoom, duration: prefersReducedMotion() ? 0 : DOTS_EASE_MS, essential: true })
      },
      retryLoad: () => now().retry(),
    }
  }, [])

  // Every new document's first entry has the key "default"; give it its own so its camera can be remembered.
  useEffect(() => {
    if (location.key === 'default') navigate(location, { replace: true, state: location.state })
  }, [location, navigate])
  // D-154: a first visit opens on the musicians — ?discipline=MUSIC, the ♪ pressed — unless the address chooses types
  // itself or opens a musician (who may be of any type). Back to this entry or a reload keeps what was chosen, also
  // «none» (everyone). After the effect above, so its navigation does not drop the parameter.
  const [musiciansFirst] = useState(() => restored === null && !searchParams.has('discipline') && !searchParams.has('musician'))
  useEffect(() => {
    if (!musiciansFirst) return
    const next = new URLSearchParams(location.search)
    next.set('discipline', 'MUSIC')
    navigate({ pathname: location.pathname, search: '?' + next.toString(), hash: location.hash }, { replace: true, state: location.state })
    // once, on the first render's address
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [musiciansFirst])
  useEffect(() => {
    if (!viewport) return
    const memory = { center: viewport.center, zoom: viewport.zoom, previewId }
    saveMapMemory(location.key, slugPreview ? { ...memory, previewSlug: slugPreview.slug } : memory)
  }, [viewport, previewId, slugPreview, location.key])

  // ?region= on load opens the region (D-10), once the map and the filter definitions are there. A restored camera
  // already shows where the user was within it.
  const deepLinkDone = useRef(restored !== null)
  useEffect(() => {
    if (deepLinkDone.current || !viewport || !regions || !filtersReady || regionMaxZoom === undefined) return
    deepLinkDone.current = true
    const selected = regions.filter((r) => filters.region?.includes(r.code))
    if (selected.length > 0) handlers.openRegions(selected, false)
  }, [viewport, regions, filtersReady, regionMaxZoom, filters.region, handlers])

  // ?musician=<slug>: fly to the pin and open its preview. A musician without a pin (or an unknown slug) opens the window
  // by its slug where the camera is; the details tell which (a 404 says «не знайдено» inside the window).
  const wantedSlug = searchParams.get('musician')
  // Once per slug: with reduced motion the camera jump reports a new viewport inside this effect, before the router has
  // dropped ?musician= from the URL, and running again on that viewport would loop.
  const handledSlug = useRef<string | null>(null)
  useEffect(() => {
    if (!wantedSlug) {
      handledSlug.current = null
      return
    }
    if (handledSlug.current === wantedSlug || !viewport || !pins) return
    handledSlug.current = wantedSlug
    const pin = pins.find((p) => p.slug === wantedSlug)
    setStack(null)
    if (pin) {
      if (mapRef.current) moveCamera(mapRef.current, { ...placeCamera(pin.lon, pin.lat, prefersReducedMotion()), zoom: PIN_ZOOM })
      setSlugPreview(null)
      setMousePreview(pin.id)
    } else {
      const { tapPreview: open, gesture: send } = latest.current
      if (open) send({ type: 'closePreview', musicianId: open })
      setMousePreview(null)
      setSlugPreview(slugTarget(queryClient, wantedSlug))
    }
    setSearchParams(
      (sp) => {
        sp.delete('musician')
        return sp
      },
      { replace: true },
    )
  }, [wantedSlug, viewport, pins, queryClient, setSearchParams])

  return {
    mapRef,
    /** Camera to open on instead of the overview (Back to this entry); null for a fresh visit. */
    initialCamera,
    level,
    items,
    names,
    placeName,
    numeralRegions: mode === 'CHOROPLETH_PLACE_PIN',
    /** map.aggregation = DOTS_PIN: every filtered pin is a dot (PinDots); those with room are avatars on top (D-106). */
    dots,
    /** --n-dot-scale at the current zoom: where the dot → pin morph starts and the pin → dot morph ends (D-108). */
    dotScale: viewport ? dotScale(viewport.zoom, pinMetrics.face) : null,
    /** The dots: the pins matching the filters, as /map/dots has them (empty until it has loaded). */
    dotPins: visiblePoints,
    placeMaxZoom,
    fillOpacity,
    muted,
    blocked: audio.status === 'blocked',
    toast: toast.message,
    /** Map data is still on its way (also again after a retry). */
    loading: loading && !loadError,
    /** Copy key of a failed load; the map offers a retry. */
    loadError,
    activeFilterCount: activeFilterCount(filters),
    selectedRegions: filters.region ?? [],
    regionOptions: filterDefs?.find((d) => d.key === 'region')?.options,
    /** «Тип митця» (D-145): the discipline filter's options, and the chosen ones. */
    disciplineOptions: filterDefs?.find((d) => d.key === 'discipline')?.options,
    selectedDisciplines: filters.discipline ?? [],
    showBack: indexes !== null && level !== null && (level !== indexes.level(0) || Boolean(filters.region?.length)),
    previewPin,
    /** The musician of the profile window: the previewed pin, or one opened by its slug without a pin. */
    preview: previewPin ?? slugPreview ?? undefined,
    previewId,
    playingId,
    /** The random music: closed, loading a musician, or playing its Deezer track (D-97…D-100). */
    radio: radio.state,
    /** The pins have loaded: the random music has something to pick from. */
    pinsLoaded: pins !== undefined,
    stack,
    handlers,
  }
}
