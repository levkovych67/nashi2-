import 'maplibre-gl/dist/maplibre-gl.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref, type RefObject } from 'react'
import Map, { type MapInstance, type MapLayerMouseEvent, type MapRef } from 'react-map-gl/maplibre'
import type { BBox, MapLevel } from '../../core/map/aggregation'
import { collapseAttributionLater } from '../../core/map/attribution'
import { ukraineCamera, type CameraMove } from '../../core/map/camera'
import { applyMapPaint, withMapPaint } from '../../core/map/mapTheme'
import { useTheme } from '../../core/theme/ThemeRoot'
import { baseMapStyle } from './baseStyle'
import { mapLimits, MAX_ZOOM, prefersReducedMotion, zoomBy, type Size } from './viewport'
import { ZoomButtons } from './ZoomButtons'
import './map.css'

export interface Viewport { zoom: number; bbox: BBox; center: [lon: number, lat: number] }
/** Taps this many px around the dots still hit them: a dot is 5–8 px across, a finger is not (D-93). */
export const DOTS_HIT_PX = 12
export interface InitialCamera { center: [lon: number, lat: number]; zoom: number }

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 }

function overviewCamera(): Extract<CameraMove, { type: 'fitBounds' }> {
  const move = ukraineCamera(NO_INSETS, true)
  if (move.type !== 'fitBounds') throw new Error('ukraineCamera must fit bounds')
  return move
}

function useElementSize(ref: RefObject<HTMLElement | null>): Size | null {
  const [size, setSize] = useState<Size | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const width = Math.round(el.clientWidth)
      const height = Math.round(el.clientHeight)
      if (!width || !height) return
      setSize((prev) => (prev?.width === width && prev.height === height ? prev : { width, height }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [ref])
  return size
}

/**
 * MapLibre map with an uncontrolled camera that opens on the whole of Ukraine (or a remembered camera), with +/− zoom
 * buttons. Reports the
 * viewport after load and after every move; `level` and the zoom are exposed as `data-level` / `data-zoom` for tests
 * and the skin. The basemap opens in the colours of the current theme and is recoloured in place when it changes.
 */
export function MapView({ ref, level, initialCamera, onViewport, onBackgroundClick, dotsLayerId, onDotsClick, children }: {
  ref?: Ref<MapRef>
  level: MapLevel | null
  /** Where to open instead of the whole of Ukraine (Back to a remembered camera). Read once, on mount. */
  initialCamera?: InitialCamera | null
  onViewport(viewport: Viewport): void
  onBackgroundClick(): void
  /** The layer of the dots (DOTS_PIN): a tap on or near them calls `onDotsClick` instead of `onBackgroundClick`. */
  dotsLayerId?: string
  onDotsClick?(lngLat: [lon: number, lat: number]): void
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  // The size must be known before the map mounts: the minimum zoom depends on it.
  const size = useElementSize(box)
  const theme = useTheme()
  // The style of the theme at mount; later theme changes go through setPaintProperty below, never a style reload.
  const [mapStyle] = useState(() => withMapPaint(baseMapStyle(import.meta.env as Record<string, string | undefined>), theme))
  const overview = useMemo(overviewCamera, [])
  const limits = useMemo(() => (size ? mapLimits(size, overview.padding) : null), [size, overview])
  const [map, setMap] = useState<MapInstance | null>(null)
  const [zoom, setZoom] = useState<number | null>(null)
  const [overDots, setOverDots] = useState(false)

  useEffect(() => {
    if (map) applyMapPaint(map, theme)
  }, [map, theme])

  // the credits fold to the (i) five seconds after they show (or on the first drag, MapLibre's own)
  useEffect(() => (box.current ? collapseAttributionLater(box.current) : undefined), [])

  const report = ({ target }: { target: MapInstance }) => {
    const b = target.getBounds()
    const c = target.getCenter()
    setZoom(target.getZoom())
    onViewport({ zoom: target.getZoom(), bbox: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()], center: [c.lng, c.lat] })
  }
  const onLoad = ({ target }: { target: MapInstance }) => {
    target.touchZoomRotate.disableRotation()
    target.keyboard.disableRotation()
    setMap(target)
    report({ target })
  }
  // Dots under the point, within DOTS_HIT_PX. The layer has a maxzoom, so from the place threshold on it finds none.
  const dotsAt = (e: MapLayerMouseEvent): boolean => {
    if (!dotsLayerId || !e.target.getLayer(dotsLayerId)) return false
    const { x, y } = e.point
    const box: [[number, number], [number, number]] = [[x - DOTS_HIT_PX, y - DOTS_HIT_PX], [x + DOTS_HIT_PX, y + DOTS_HIT_PX]]
    return e.target.queryRenderedFeatures(box, { layers: [dotsLayerId] }).length > 0
  }
  const onClick = (e: MapLayerMouseEvent) => {
    // a tap on a marker reaches the map too; only a tap on the map itself closes sheets
    if ((e.originalEvent.target as Element | null)?.closest('.maplibregl-marker')) return
    if (onDotsClick && dotsAt(e)) onDotsClick([e.lngLat.lng, e.lngLat.lat])
    else onBackgroundClick()
  }
  // a pointer over the dots shows they can be pressed (a mouse only: touch has no hover; not while dragging)
  const onMouseMove = (e: MapLayerMouseEvent) => {
    if (e.originalEvent.buttons === 0) setOverDots(dotsAt(e))
  }

  return (
    <div ref={box} className="n-map" data-testid="map" data-level={level ?? undefined} data-zoom={zoom?.toFixed(2)}>
      {limits && (
        <Map
          ref={ref}
          mapStyle={mapStyle}
          initialViewState={
            initialCamera
              ? { longitude: initialCamera.center[0], latitude: initialCamera.center[1], zoom: initialCamera.zoom }
              : { bounds: overview.bounds, fitBoundsOptions: { padding: overview.padding } }
          }
          minZoom={limits.minZoom}
          maxZoom={MAX_ZOOM}
          maxBounds={limits.maxBounds}
          dragRotate={false}
          pitchWithRotate={false}
          touchPitch={false}
          maxPitch={0}
          renderWorldCopies={false}
          attributionControl={{ compact: true }}
          onLoad={onLoad}
          onMoveEnd={report}
          onClick={onClick}
          onMouseMove={dotsLayerId ? onMouseMove : undefined}
          onMouseOut={() => setOverDots(false)}
          cursor={overDots ? 'pointer' : undefined}
        >
          {children}
        </Map>
      )}
      {limits && map && zoom !== null && (
        <ZoomButtons
          zoom={zoom}
          minZoom={limits.reachableMinZoom}
          maxZoom={MAX_ZOOM}
          onZoomIn={() => zoomBy(map, 1, prefersReducedMotion())}
          onZoomOut={() => zoomBy(map, -1, prefersReducedMotion())}
        />
      )}
    </div>
  )
}
