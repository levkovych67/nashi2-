import { useDesign } from '../core/design/config'
import { BottomSheet } from '../ui/layout/BottomSheet'
import { Toast } from '../ui/layout/Toast'
import { resolveVariant } from '../ui/variants'
import { BackToUkraine } from '../ui/map/BackToUkraine'
import { ChoroplethLegend } from '../ui/map/ChoroplethLegend'
import type { FilterSheet } from '../ui/map/FilterSheet'
import { MapControls } from '../ui/map/MapControls'
import { MapMarkers } from '../ui/map/MapMarkers'
import { MapStatus } from '../ui/map/MapStatus'
import { MapOverlays } from '../ui/map/MapOverlays'
import { MapView } from '../ui/map/MapView'
import { NearMeButton } from '../ui/map/NearMeButton'
import { OriginNotice } from '../ui/map/OriginNotice'
import { DOTS_LAYER_ID, PinDots } from '../ui/map/PinDots'
import { PinStackList } from '../ui/map/PinStackList'
import { MusicianPreview } from '../ui/musician/MusicianPreview'
import { ResultsCount } from '../ui/map/ResultsCount'
import { SoundToggle } from '../ui/map/SoundToggle'
import { useMapController } from '../ui/map/useMapController'

export default function MapPage() {
  const map = useMapController()
  const { handlers, preview, previewPin, stack } = map
  const Filters = resolveVariant<Parameters<typeof FilterSheet>[0]>('filters.region', useDesign())
  const filterProps = {
    options: map.regionOptions ?? [],
    selected: map.selectedRegions,
    activeCount: map.activeFilterCount,
    onApply: handlers.applyRegions,
  }
  return (
    <div className="n-map-screen">
      <div className="n-map-body">
        {Filters && map.regionOptions && <Filters slot="panel" {...filterProps} />}
        <div className="n-map-stage">
          <MapView
            ref={map.mapRef}
            level={map.level}
            initialCamera={map.initialCamera}
            onViewport={handlers.onViewport}
            onBackgroundClick={handlers.closeSheets}
            dotsLayerId={map.dots ? DOTS_LAYER_ID : undefined}
            onDotsClick={handlers.onDots}
          >
            <MapOverlays fillOpacity={map.fillOpacity} beforeId={map.dots ? DOTS_LAYER_ID : undefined} />
            {map.dots && map.placeMaxZoom !== undefined && map.dotPins.length > 0 && (
              <PinDots pins={map.dotPins} placeMaxZoom={map.placeMaxZoom} />
            )}
            <MapMarkers
              items={map.items}
              names={map.names}
              placeName={map.placeName}
              numeralRegions={map.numeralRegions}
              playingId={map.playingId}
              selectedId={map.previewId}
              handlers={handlers}
            />
          </MapView>
          <MapControls
            sound={<SoundToggle muted={map.muted} blocked={map.blocked} onToggle={handlers.toggleSound} />}
            count={
              <>
                {map.choroplethLegend && <ChoroplethLegend />}
                {map.resultsCount !== null && <ResultsCount count={map.resultsCount} />}
              </>
            }
            status={<MapStatus loading={map.loading} error={map.loadError} onRetry={handlers.retryLoad} />}
          >
            {Filters && map.regionOptions && <Filters slot="button" {...filterProps} />}
            <NearMeButton onClick={handlers.nearMe} />
            {map.showBack && <BackToUkraine onClick={handlers.backToUkraine} />}
          </MapControls>
          <Toast message={map.toast} />
          {preview ? (
            <MusicianPreview
              key={preview.slug}
              target={preview}
              onClose={handlers.closeSheets}
              onShowOnMap={previewPin ? () => handlers.showPin(previewPin) : undefined}
            />
          ) : (
            stack && (
              <BottomSheet label={stack.title} title={stack.title} testId="pin-stack" onClose={handlers.closeSheets}>
                <PinStackList pins={stack.pins} onSelect={handlers.onPin} />
              </BottomSheet>
            )
          )}
        </div>
      </div>
      <OriginNotice />
    </div>
  )
}
