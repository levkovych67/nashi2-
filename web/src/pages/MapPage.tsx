import { Suspense, type CSSProperties } from 'react'
import { Outlet, useMatch } from 'react-router-dom'
import { usePublicConfig } from '../api/queries'
import { useDesign } from '../core/design/config'
import { useCopy } from '../core/i18n/copy'
import { isDisciplineBar } from '../core/map/disciplineBar'
import { isPinMorph } from '../core/map/pinMorph'
import { PageHead } from '../ui/layout/PageHead'
import { BottomSheet } from '../ui/layout/BottomSheet'
import { Toast } from '../ui/layout/Toast'
import { resolveVariant } from '../ui/variants'
import { BackToUkraine } from '../ui/map/BackToUkraine'
import { DisciplineBar } from '../ui/map/DisciplineBar'
import type { FilterSheet } from '../ui/map/FilterSheet'
import { MapControls } from '../ui/map/MapControls'
import { MapMarkers } from '../ui/map/MapMarkers'
import { MapStatus } from '../ui/map/MapStatus'
import { MapOverlays } from '../ui/map/MapOverlays'
import { MapSearch } from '../ui/map/MapSearch'
import { MapView } from '../ui/map/MapView'
import { OriginInfo } from '../ui/map/OriginInfo'
import { OriginNotice } from '../ui/map/OriginNotice'
import { DOTS_LAYER_ID, PinDots } from '../ui/map/PinDots'
import { PinStackList } from '../ui/map/PinStackList'
import { RadioButton } from '../ui/map/RadioButton'
import { RadioPlayer } from '../ui/map/RadioPlayer'
import { SoundHint } from '../ui/map/SoundHint'
import { MusicianPreview } from '../ui/musician/MusicianPreview'
import { useMapController } from '../ui/map/useMapController'

export default function MapPage() {
  const t = useCopy()
  const map = useMapController()
  // /suggest is a child of the map, and its window sets the head itself: one <title> at a time
  const onSuggest = useMatch('/suggest') !== null
  const { handlers, preview, previewPin, stack } = map
  const design = useDesign()
  const Filters = resolveVariant<Parameters<typeof FilterSheet>[0]>('filters.region', design)
  // map.pin-morph (D-113): how the pins flow out of their dots; a value the core does not know falls back to BUBBLE
  const variant = design.variant('map.pin-morph')
  const morph = map.dots ? (isPinMorph(variant) ? variant : 'BUBBLE') : null
  // map.origin-notice (D-152): INFO_BUTTON — the «i» beside the sound; any other value keeps the bar under the map
  const originInfo = design.variant('map.origin-notice') === 'INFO_BUTTON'
  const profileFlow = usePublicConfig().data?.submission.profileFlow === true
  // map.discipline-bar (D-153): the look of the artist types' buttons at the bottom; they toggle the discipline filter
  const barVariant = design.variant('map.discipline-bar')
  const disciplineBar = isDisciplineBar(barVariant) ? barVariant : 'ICON_ROW'
  const filterProps = {
    options: map.regionOptions ?? [],
    selected: map.selectedRegions,
    disciplineOptions: map.disciplineOptions,
    selectedDisciplines: map.selectedDisciplines,
    activeCount: map.activeFilterCount,
    onApply: handlers.applyRegions,
  }
  return (
    <div className="n-map-screen">
      {!onSuggest && <PageHead title={t('seo.home.title')} description={t('seo.home.description')} />}
      <div className="n-map-body">
        {Filters && map.regionOptions && <Filters slot="panel" {...filterProps} />}
        {/* data-dots: how many dots the map draws (the filtered pins), for tests; there is no count on screen (D-95).
            --n-dot-scale: the dot over the pin face at this zoom, where the pins' morph starts and ends (D-108). */}
        <div
          className="n-map-stage"
          data-dots={map.dots ? map.dotPins.length : undefined}
          style={map.dots && map.dotScale !== null ? ({ '--n-dot-scale': map.dotScale.toFixed(4) } as CSSProperties) : undefined}
        >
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
            {map.dots && map.dotPins.length > 0 && <PinDots pins={map.dotPins} />}
            <MapMarkers
              items={map.items}
              names={map.names}
              placeName={map.placeName}
              numeralRegions={map.numeralRegions}
              playingId={map.playingId}
              selectedId={map.previewId}
              morph={morph}
              handlers={handlers}
            />
          </MapView>
          {/* before the controls: the filter sheet (inside them) opens over it, as the previews do */}
          <DisciplineBar variant={disciplineBar} selected={map.selectedDisciplines} onToggle={handlers.toggleDiscipline} />
          {map.radio.status !== 'closed' && (
            <RadioPlayer
              radio={map.radio}
              placeName={map.placeName.get(map.radio.pin.placeId) ?? ''}
              onShowOnMap={handlers.showOnMap}
              onShuffle={handlers.playRadio}
              onClose={handlers.closeRadio}
            />
          )}
          <MapControls
            sound={
              <>
                <MapSearch />
                <RadioButton open={map.radio.status !== 'closed'} disabled={!map.pinsLoaded} onPlay={handlers.playRadio} />
                <SoundHint blocked={map.blocked} />
                {originInfo && <OriginInfo selected={map.selectedDisciplines} suggestSelf={profileFlow} />}
              </>
            }
            status={<MapStatus loading={map.loading} error={map.loadError} onRetry={handlers.retryLoad} />}
          >
            {Filters && map.regionOptions && <Filters slot="button" {...filterProps} />}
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
      {!originInfo && <OriginNotice />}
      {/* /suggest: the suggestion window over this map (D-122); its chunk on its way leaves the map as it is */}
      <Suspense fallback={null}>
        <Outlet />
      </Suspense>
    </div>
  )
}
