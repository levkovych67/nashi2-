import { DISCIPLINES } from '../../../core/map/mapData'
import { PIN_BADGE } from '../../../core/map/pinBadge'
import type { Discipline } from '../../../core/submission/workTypes'
import { DisciplineGlyph } from '../../map/disciplineIcons'
import { FieldError } from '../Field'
import type { FormCopy } from './copy'

export const MAX_DISCIPLINES = 3

interface Props {
  id: string
  value: Discipline[]
  onChange(next: Discipline[]): void
  t: FormCopy
  error?: string
}

/**
 * The kinds of art of the profile (D-136, D-159): 1..3 of the eight, each with the glyph of its pin badge. The order is
 * the order of choosing, the first is the main one (D-137); «Зробити основним» moves another one to the front.
 */
export function DisciplinesField({ id, value, onChange, t, error }: Props) {
  const full = value.length >= MAX_DISCIPLINES
  const toggle = (d: Discipline) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d])
  return (
    <fieldset className="n-suggest__field n-disciplines" aria-describedby={[`${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ')}>
      <legend>{t('profile.field.disciplines.label')}</legend>
      <small id={`${id}-hint`}>{t('profile.field.disciplines.hint')}</small>
      <div className="n-disciplines__grid">
        {DISCIPLINES.map((d, i) => {
          const on = value.includes(d)
          return (
            <label key={d} className="n-disciplines__item" data-selected={on} data-discipline={d}>
              <input
                type="checkbox"
                className="n-choice"
                data-field={i === 0 ? 'disciplines' : undefined}
                aria-invalid={error ? true : undefined}
                checked={on}
                disabled={!on && full}
                onChange={() => toggle(d)}
              />
              <DisciplineGlyph icon={PIN_BADGE[d]} size={22} />
              <span>{t(`discipline.${d}`)}</span>
            </label>
          )
        })}
      </div>
      {value.length > 0 && (
        <ol className="n-disciplines__order" aria-label={t('profile.discipline.order')} data-testid="disciplines-order">
          {value.map((d, i) => (
            <li key={d}>
              <span>{t(`discipline.${d}`)}</span>
              {i === 0 ? (
                <small className="n-disciplines__main">{t('profile.discipline.main')}</small>
              ) : (
                <button
                  type="button"
                  className="n-button n-button--compact"
                  onClick={() => onChange([d, ...value.filter((x) => x !== d)])}
                  aria-label={t('profile.discipline.makeMain', { name: t(`discipline.${d}`) })}
                >
                  {t('profile.discipline.makeMainShort')}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
      <FieldError id={id} error={error} />
    </fieldset>
  )
}
