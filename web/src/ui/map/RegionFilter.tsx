import { useId, useMemo, useState } from 'react'
import type { components } from '../../api/types.gen'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import { PIN_BADGE } from '../../core/map/pinBadge'
import { DisciplineGlyph } from './disciplineIcons'

export interface RegionOption { value: string; label: string; count?: number }

type Discipline = components['schemas']['Discipline']

const norm = (s: string) => s.trim().toLocaleLowerCase('uk')

/** The disciplines a choice is worth showing for: those that have artists; none when only one has (D-145). */
export function shownDisciplines(options: readonly RegionOption[] | undefined): RegionOption[] {
  const withArtists = (options ?? []).filter((o) => (o.count ?? 0) > 0 && o.value in PIN_BADGE)
  return withArtists.length > 1 ? withArtists : []
}

/**
 * filters.region = SHEET_LIST: «Тип митця» (D-145: a choice of disciplines with their badge glyph, name and count,
 * shown once there are artists of two or more) over a search field and a multi-select list of regions. The choice is a
 * draft until «Застосувати»; «Скинути» clears both at once. Mount it with a `key` of the applied values to restart the
 * draft.
 */
export function RegionFilter({ options, selected, disciplineOptions, selectedDisciplines = [], onApply, onReset }: {
  options: RegionOption[]
  selected: string[]
  /** The discipline filter's options (GET /filters); those without artists are left out */
  disciplineOptions?: RegionOption[]
  selectedDisciplines?: string[]
  onApply(regions: string[], disciplines: string[]): void
  onReset(): void
}) {
  const t = useCopy()
  const [draft, setDraft] = useState(selected)
  const [disciplines, setDisciplines] = useState(selectedDisciplines)
  const [query, setQuery] = useState('')
  const listId = useId()
  const matches = useMemo(() => options.filter((o) => norm(o.label).includes(norm(query))), [options, query])
  const kinds = useMemo(() => shownDisciplines(disciplineOptions), [disciplineOptions])
  const toggle = (value: string, on: boolean) =>
    setDraft((prev) => (on ? [...prev.filter((v) => v !== value), value] : prev.filter((v) => v !== value)))
  const toggleDiscipline = (value: string, on: boolean) =>
    setDisciplines((prev) => (on ? [...prev.filter((v) => v !== value), value] : prev.filter((v) => v !== value)))

  return (
    <div className="n-region-filter">
      {kinds.length > 0 && (
        <div className="n-region-filter__kinds" role="group" aria-label={t('filters.discipline')} data-testid="discipline-filter">
          <p className="n-region-filter__heading" aria-hidden="true">
            {t('filters.discipline')}
          </p>
          <div className="n-region-filter__chips">
            {kinds.map((o) => (
              <label key={o.value} className="n-region-filter__chip">
                <input
                  type="checkbox"
                  className="n-region-filter__chip-input"
                  checked={disciplines.includes(o.value)}
                  onChange={(e) => toggleDiscipline(o.value, e.target.checked)}
                />
                <DisciplineGlyph icon={PIN_BADGE[o.value as Discipline]} size={16} />
                <span>{t(`discipline.${o.value}` as CopyKey)}</span>
                {o.count !== undefined && <small>{o.count}</small>}
              </label>
            ))}
          </div>
        </div>
      )}
      <input
        type="search"
        className="n-field n-region-filter__search"
        aria-label={t('filters.region')}
        placeholder={t('filters.region')}
        aria-controls={listId}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div id={listId} className="n-region-filter__list" role="group" aria-label={t('filters.region')}>
        {matches.map((o) => (
          <label key={o.value} className="n-region-filter__option">
            <input type="checkbox" className="n-choice" checked={draft.includes(o.value)} onChange={(e) => toggle(o.value, e.target.checked)} />
            <span>{o.label}</span>
            {o.count !== undefined && <small>{o.count}</small>}
          </label>
        ))}
        {matches.length === 0 && <p role="status">{t('list.empty')}</p>}
      </div>
      <div className="n-region-filter__actions">
        <button type="button" className="n-button" onClick={onReset}>
          {t('filters.reset')}
        </button>
        <button
          type="button"
          className="n-button n-button--primary"
          onClick={() => onApply(draft, disciplines.filter((d) => kinds.some((o) => o.value === d)))}
        >
          {t('filters.apply')}
        </button>
      </div>
    </div>
  )
}
