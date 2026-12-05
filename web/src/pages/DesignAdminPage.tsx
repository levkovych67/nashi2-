import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useDesignAdmin } from '../core/design/AdminDesignRoot'
import { loadDesignConfig, useDesign } from '../core/design/config'
import { DEFAULT_VARIANTS, SUPPORTED_VARIANTS } from '../core/design/defaults'
import type { DecisionId } from '../core/design/types'
import { DISCIPLINE_BARS } from '../core/map/disciplineBar'
import { PIN_BADGE_STYLES } from '../core/map/pinBadge'
import { MORPH_ENTER_MS, MORPH_LEAVE_MS, PIN_MORPHS, type PinMorph } from '../core/map/pinMorph'
import { BadgePreview } from '../ui/designAdmin/BadgePreview'
import { BADGE_INFO } from '../ui/designAdmin/badges'
import { DisciplineBarPreview } from '../ui/designAdmin/DisciplineBarPreview'
import { DISCIPLINE_BAR_INFO } from '../ui/designAdmin/disciplineBars'
import { MorphPreview } from '../ui/designAdmin/MorphPreview'
import { MORPH_INFO } from '../ui/designAdmin/morphs'
import { prefersReducedMotion } from '../ui/map/viewport'
import '../ui/designAdmin/designAdmin.css'

/** When the preview repeats by itself: the variant's whole way out of the dot (or back), then a pause to look at it. */
const AUTOPLAY_HOLD_MS = 900
const DECISIONS = Object.keys(DEFAULT_VARIANTS) as DecisionId[]

/** Keeps the page out of search engines while it is open (D-110). */
function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    const title = document.title
    document.title = 'Дизайн-адмінка — Наші'
    return () => {
      meta.remove()
      document.title = title
    }
  }, [])
}

function MorphCard({ morph, chosen, reduced, onChoose }: { morph: PinMorph; chosen: boolean; reduced: boolean; onChoose(): void }) {
  const info = MORPH_INFO[morph]
  const [pins, setPins] = useState(true)
  const [auto, setAuto] = useState(!reduced)
  useEffect(() => {
    if (!auto || reduced) return
    const timer = setTimeout(() => setPins((p) => !p), (pins ? MORPH_ENTER_MS[morph] : MORPH_LEAVE_MS[morph]) + AUTOPLAY_HOLD_MS)
    return () => clearTimeout(timer)
  }, [auto, reduced, pins, morph])
  const titleId = `morph-${morph.toLowerCase()}-title`
  return (
    <article className="n-card n-design-admin__morph" aria-labelledby={titleId} data-testid={`morph-${morph.toLowerCase()}`} data-chosen={chosen || undefined}>
      <MorphPreview morph={morph} pins={reduced || pins} reduced={reduced} />
      {!reduced && (
        <div className="n-design-admin__play">
          <button type="button" className="n-button n-button--compact" onClick={() => setPins((p) => !p)}>
            {pins ? 'Програти: назад у цяточки' : 'Програти: цяточки в піни'}
          </button>
          <button type="button" className="n-button n-button--compact" aria-pressed={auto} onClick={() => setAuto((a) => !a)}>
            Автоповтор
          </button>
        </div>
      )}
      <h3 id={titleId} className="n-design-admin__name">
        {info.name} <code>{morph}</code>
        {info.recommended && <span className="n-design-admin__tag n-design-admin__tag--accent">Рекомендую</span>}
        {chosen && <span className="n-design-admin__tag">Зараз на карті</span>}
      </h3>
      <p>{info.description}</p>
      <ul className="n-design-admin__pros">
        <li>
          <b>Плюс.</b> {info.plus}
        </li>
        <li>
          <b>Мінус.</b> {info.minus}
        </li>
      </ul>
      <button
        type="button"
        className={chosen ? 'n-button' : 'n-button n-button--primary'}
        aria-pressed={chosen}
        data-testid={`choose-${morph.toLowerCase()}`}
        onClick={onChoose}
      >
        {chosen ? 'Обрано' : 'Обрати'}
      </button>
    </article>
  )
}

type VariantInfo = { name: string; description: string; plus: string; minus: string; recommended?: boolean }

/** A card of one variant of a decision: its live preview, what it is, a plus and a minus, «Обрати». */
function VariantCard({ prefix, variant, info, preview, chosen, onChoose }: {
  /** test ids `<prefix>-<variant>` and `choose-<prefix>-<variant>` */
  prefix: string
  variant: string
  info: VariantInfo
  preview: ReactNode
  chosen: boolean
  onChoose(): void
}) {
  const key = `${prefix}-${variant.toLowerCase()}`
  const titleId = `${key}-title`
  return (
    <article className="n-card n-design-admin__morph" aria-labelledby={titleId} data-testid={key} data-chosen={chosen || undefined}>
      {preview}
      <h3 id={titleId} className="n-design-admin__name">
        {info.name} <code>{variant}</code>
        {info.recommended && <span className="n-design-admin__tag n-design-admin__tag--accent">Рекомендую</span>}
        {chosen && <span className="n-design-admin__tag">Зараз на карті</span>}
      </h3>
      <p>{info.description}</p>
      <ul className="n-design-admin__pros">
        <li>
          <b>Плюс.</b> {info.plus}
        </li>
        <li>
          <b>Мінус.</b> {info.minus}
        </li>
      </ul>
      <button
        type="button"
        className={chosen ? 'n-button' : 'n-button n-button--primary'}
        aria-pressed={chosen}
        data-testid={`choose-${key}`}
        onClick={onChoose}
      >
        {chosen ? 'Обрано' : 'Обрати'}
      </button>
    </article>
  )
}

/**
 * /design-admin (D-110…D-117, D-148, D-153), on in development only (D-111): previews of the three ways a dot flows into its pin,
 * with a choice that applies to the whole app in this browser at once, and an override for every other decision of
 * the registry. A local experiment, not an approval: the studio approves (studio/handoff/decisions.json).
 */
export default function DesignAdminPage() {
  useNoIndex()
  const admin = useDesignAdmin()
  const design = useDesign()
  const [reduced] = useState(prefersReducedMotion)
  // the app without the overrides: what «Без підміни» means for each decision
  const base = useMemo(() => (admin ? loadDesignConfig(admin.base) : null), [admin])
  if (!admin || !base) return null
  const current = design.variant('map.pin-morph')
  const badge = design.variant('map.pin-badge')
  const disciplineBar = design.variant('map.discipline-bar')
  const overridden = Object.keys(admin.overrides).length
  return (
    <div className="n-design-admin" data-testid="design-admin">
      <div className="n-design-admin__page">
        <header className="n-design-admin__header">
          <h1>Дизайн-адмінка</h1>
          <p>Тут можна випробувати дизайнерські рішення наживо, не змінюючи сайту для інших.</p>
        </header>
        <p className="n-card n-design-admin__banner" role="note">
          Це локальна підміна лише в цьому браузері, а не затвердження. Затверджує рішення студія:{' '}
          <code>studio/handoff/decisions.json</code>. Сторінка є лише в режимі розробки.
        </p>

        <section className="n-design-admin__section" aria-labelledby="design-admin-morph">
          <div className="n-design-admin__lead">
            <h2 id="design-admin-morph">Перетікання цяточки в пін</h2>
            <p>
              Як цяточка стає піном з аватаркою, коли наближаєшся до міста, і як пін повертається в цяточку. Превʼю — справжні
              піни карти з тими самими класами й ключовими кадрами.
            </p>
            {reduced && (
              <p className="n-design-admin__note" role="status">
                У системі ввімкнено «Зменшити рух»: превʼю показують кінцевий стан без анімації, і на карті цяточки й піни
                просто міняються.
              </p>
            )}
            <Link className="n-button n-button--compact" to="/">
              Відкрити карту
            </Link>
          </div>
          <div className="n-design-admin__morphs">
            {PIN_MORPHS.map((morph) => (
              <MorphCard key={morph} morph={morph} chosen={current === morph} reduced={reduced} onChoose={() => admin.set('map.pin-morph', morph)} />
            ))}
          </div>
        </section>

        <section className="n-design-admin__section" aria-labelledby="design-admin-badge">
          <div className="n-design-admin__lead">
            <h2 id="design-admin-badge">Позначка дисципліни на піні</h2>
            <p>
              Маленький значок у куті піна з аватаркою: нота — музика, пензель — живопис, бюст — скульптура, циркуль —
              архітектура й дизайн, маска — акторство, хлопавка — режисура, книга — література, екран — цифрові медіа.
              Митець кількох дисциплін — значок основної. Цяточки без значка.
            </p>
          </div>
          <div className="n-design-admin__morphs">
            {PIN_BADGE_STYLES.map((variant) => (
              <VariantCard
                key={variant}
                prefix="badge"
                variant={variant}
                info={BADGE_INFO[variant]}
                preview={<BadgePreview variant={variant} />}
                chosen={badge === variant}
                onChoose={() => admin.set('map.pin-badge', variant)}
              />
            ))}
          </div>
        </section>

        <section className="n-design-admin__section" aria-labelledby="design-admin-disciplines">
          <div className="n-design-admin__lead">
            <h2 id="design-admin-disciplines">Кнопки типів митців</h2>
            <p>
              Унизу карти, де була смуга пояснення: кнопка для кожного типу митця з тим самим значком, що на піні. На
              карті кнопка вмикає свій тип у фільтрі «Тип митця» (можна кілька; жодного — усі митці). Натисніть кілька
              в превʼю, щоб побачити обраний стан.
            </p>
          </div>
          <div className="n-design-admin__morphs">
            {DISCIPLINE_BARS.map((variant) => (
              <VariantCard
                key={variant}
                prefix="discipline-bar"
                variant={variant}
                info={DISCIPLINE_BAR_INFO[variant]}
                preview={<DisciplineBarPreview variant={variant} />}
                chosen={disciplineBar === variant}
                onChoose={() => admin.set('map.discipline-bar', variant)}
              />
            ))}
          </div>
        </section>

        <section className="n-design-admin__section" aria-labelledby="design-admin-all">
          <div className="n-design-admin__lead">
            <h2 id="design-admin-all">Усі рішення</h2>
            <p>Затверджене значення з decisions.json і підміна для цього браузера. Лише варіанти, які підтримує продукт.</p>
          </div>
          <div className="n-card n-design-admin__table-card">
            <table className="n-design-admin__table">
              <thead>
                <tr>
                  <th scope="col">Рішення</th>
                  <th scope="col">У decisions.json</th>
                  <th scope="col">Підміна</th>
                </tr>
              </thead>
              <tbody>
                {DECISIONS.map((id) => {
                  const entry = admin.base.decisions[id]
                  const options = SUPPORTED_VARIANTS[id]
                  const override = admin.overrides[id]
                  return (
                    <tr key={id} data-testid={`decision-${id}`} data-overridden={override ? true : undefined}>
                      <th scope="row">
                        <code>{id}</code>
                        {override && <span className="n-design-admin__tag n-design-admin__tag--accent">підмінено</span>}
                      </th>
                      <td>
                        {entry ? (
                          <>
                            <code>{entry.variant}</code> · {entry.status === 'APPROVED' ? 'затверджено' : 'пропозиція'}
                          </>
                        ) : (
                          <>
                            — · типово <code>{DEFAULT_VARIANTS[id]}</code>
                          </>
                        )}
                      </td>
                      <td>
                        {options ? (
                          <select
                            className="n-field n-design-admin__select"
                            aria-label={`Підміна ${id}`}
                            value={override ?? ''}
                            onChange={(e) => admin.set(id, e.target.value || null)}
                          >
                            <option value="">Без підміни ({base.variant(id)})</option>
                            {options.map((v) => (
                              <option key={v} value={v}>
                                {v}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="n-design-admin__muted">вільний ID: читається з файлів дизайну</span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <button type="button" className="n-button" disabled={overridden === 0} onClick={admin.reset} data-testid="design-admin-reset">
            Скинути все{overridden > 0 ? ` (${overridden})` : ''}
          </button>
        </section>
      </div>
    </div>
  )
}
