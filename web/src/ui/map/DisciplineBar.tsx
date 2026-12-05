import { useState } from 'react'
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
 * in the look of map.discipline-bar. For now a button only looks pressed (aria-pressed, here and nowhere else): it
 * filters nothing and moves nothing, so the owner can judge the look first. Each is named by the discipline's full name;
 * CHIPS and DOCK show a short word of it.
 */
export function DisciplineBar({ variant }: { variant: DisciplineBarStyle }) {
  const t = useCopy()
  const [pressed, setPressed] = useState<ReadonlySet<Discipline>>(() => new Set())
  const toggle = (d: Discipline) =>
    setPressed((prev) => {
      const next = new Set(prev)
      if (!next.delete(d)) next.add(d)
      return next
    })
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
              aria-pressed={pressed.has(d)}
              aria-label={label}
              title={variant === 'ICON_ROW' ? label : undefined}
              onClick={() => toggle(d)}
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
