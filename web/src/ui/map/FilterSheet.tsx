import { useCallback, useState } from 'react'
import { BottomSheet } from '../layout/BottomSheet'
import { useCopy } from '../../core/i18n/copy'
import { FilterIcon } from './mapIcons'
import { RegionFilter, type RegionOption } from './RegionFilter'
import { useDesktop } from './useDesktop'

/**
 * filters.region = SHEET_LIST, with «Тип митця» over the regions (D-145). From 1024 px a left panel (`slot="panel"`, a
 * flex sibling that narrows the map);
 * below, a round funnel button (`slot="button"`, D-101) that opens the same list in a bottom sheet positioned against
 * the map overlay it is rendered in. Active conditions show as an accent dot on its corner; only its name says how many.
 * The other slot renders nothing.
 */
export function FilterSheet({ slot, options, selected, disciplineOptions, selectedDisciplines = [], activeCount, onApply }: {
  slot: 'panel' | 'button'
  options: RegionOption[]
  selected: string[]
  disciplineOptions?: RegionOption[]
  selectedDisciplines?: string[]
  activeCount: number
  onApply(regions: string[], disciplines: string[]): void
}) {
  const t = useCopy()
  const desktop = useDesktop()
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const filter = (
    <RegionFilter
      key={`${selected.join(',')}|${selectedDisciplines.join(',')}`}
      options={options}
      selected={selected}
      disciplineOptions={disciplineOptions}
      selectedDisciplines={selectedDisciplines}
      onApply={(regions, disciplines) => {
        onApply(regions, disciplines)
        close()
      }}
      onReset={() => {
        onApply([], [])
        close()
      }}
    />
  )

  if (desktop !== (slot === 'panel')) return null
  if (desktop) {
    return (
      <aside className="n-filter-panel" aria-label={t('filters.title')}>
        <h2 className="n-sheet__title">{t('filters.title')}</h2>
        {filter}
      </aside>
    )
  }
  return (
    <>
      <button
        type="button"
        className="n-button n-button--icon n-map-button n-map-icon"
        data-testid="filters-open"
        data-active={activeCount > 0 || undefined}
        aria-label={activeCount > 0 ? t('filters.activeAria', { count: activeCount }) : t('filters.title')}
        title={t('filters.title')}
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <FilterIcon />
        {activeCount > 0 && <span className="n-map-icon__dot" aria-hidden="true" />}
      </button>
      {open && (
        <BottomSheet label={t('filters.title')} title={t('filters.title')} testId="filters-sheet" onClose={close}>
          {filter}
        </BottomSheet>
      )}
    </>
  )
}
