import type { components } from '../../api/types.gen'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import type { DisciplineBarStyle } from '../../core/map/disciplineBar'
import { DISCIPLINES } from '../../core/map/mapData'
import { PIN_BADGE } from '../../core/map/pinBadge'
import { DisciplineGlyph } from './disciplineIcons'

type Discipline = components['schemas']['Discipline']

const ITEM: Record<DisciplineBarStyle, string> = {
  ICON_ROW: 'n-button n-button--icon n-map-button n-map-icon n-discipline-bar__item',
  CHIPS: 'n-button n-button--compact n-discipline-bar__item n-discipline-bar__chip',
  DOCK: 'n-discipline-bar__item n-discipline-bar__cell',
}

/**
 * The buttons of the artist types at the bottom of the map (D-153), one per discipline with the glyph of its pin badge,
 * in the look of map.discipline-bar. A button toggles its discipline in the map's selection of types — the same one as
 * «Тип митця» in the filters (?discipline=), so several can be on at once (any of them matches) and none means all.
 * `aria-pressed` is that selection. Each is named by the discipline's full name; CHIPS and DOCK show a short word of it.
 */
export function DisciplineBar({ variant, selected, onToggle }: {
  variant: DisciplineBarStyle
  /** The chosen disciplines (the filter's values). */
  selected: readonly string[]
  onToggle(discipline: Discipline): void
}) {
  const t = useCopy()
  return (
    <div className={`n-discipline-bar n-discipline-bar--${variant.toLowerCase().replace('_', '-')}`} data-testid="discipline-bar" data-variant={variant}>
      <div className="n-discipline-bar__track" role="group" aria-label={t('map.disciplineBar')}>
        {DISCIPLINES.map((d) => {
          const label = t(`discipline.${d}` as CopyKey)
          return (
            <button
              key={d}
              type="button"
              className={ITEM[variant]}
              data-discipline={d}
              aria-pressed={selected.includes(d)}
              aria-label={label}
              title={variant === 'ICON_ROW' ? label : undefined}
              onClick={() => onToggle(d)}
            >
              <DisciplineGlyph icon={PIN_BADGE[d]} size={variant === 'CHIPS' ? 18 : variant === 'DOCK' ? 22 : 24} />
              {variant !== 'ICON_ROW' && <span className="n-discipline-bar__label">{t(`discipline.short.${d}` as CopyKey)}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
