import { useEffect, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useCopy, type CopyKey } from '../../core/i18n/copy'
import { PhaseTimer } from '../../core/navSlot/phaseTimer'
import { GalychynaIcon, HelpIcon, MotoIcon, TsybuliaIcon } from './navIcons'

declare global {
  interface Window {
    /** e2e / mock runs only: keeps the slot on its first phase (visual baselines). Set before the app loads. */
    __nashiSlotFrozen?: boolean
  }
}

// Never read in a production build: the condition is false there and the lookup is dropped.
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_API_MOCK === '1'

export type SlotPhaseId = 'tsybulia' | 'moto' | 'galychyna' | 'yedril' | 'about'

export interface SlotPhase {
  id: SlotPhaseId
  /** Accessible name and tooltip. */
  label: CopyKey
  /** An external site: a real link, opened in this tab. */
  href?: string
  /** A page of this app. */
  to?: string
  icon: ReactNode
}

/**
 * The one place with the order, addresses and names of the slot's phases (D-82, D-118, D-121): Цибуля → Дріл Мото →
 * Галичина → Є → Про проєкт, always five. «Про проєкт» lives here since the menu is gone; «Останні» has its own bell
 * in the bar, and suggesting a musician its own «+» (D-118).
 */
export const SLOT_PHASES: readonly SlotPhase[] = [
  { id: 'tsybulia', label: 'navSlot.tsybulia', href: 'https://tsybulia.radio.fm/', icon: <TsybuliaIcon /> },
  { id: 'moto', label: 'navSlot.moto', href: 'https://ye-dril.com/moto', icon: <MotoIcon /> },
  { id: 'galychyna', label: 'navSlot.galychyna', href: 'https://galychyna.online/', icon: <GalychynaIcon /> },
  {
    id: 'yedril',
    label: 'navSlot.yedril',
    href: 'https://ye-dril.com/',
    icon: (
      <span className="n-slot__ye" aria-hidden="true">
        Є
      </span>
    ),
  },
  { id: 'about', label: 'nav.about', to: '/about', icon: <HelpIcon /> },
]

/** Only keyboard focus holds the phase: a link clicked with the mouse keeps a focus without a ring. */
const keyboardFocus = (el: Element | null) => {
  if (!el) return false
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

export interface NavSlotProps {
  /** A panel of the top bar is open: the phase holds. */
  paused: boolean
}

/**
 * The rotating button at the end of the top bar (ROTATING-NAV-BUTTON-PROMPT.md, D-81, D-82): one 44 × 44 slot whose
 * action changes in turn; every phase of a cycle lasts the same, 1, 1, 2, 3, 5, 8… s by cycle. Hover, keyboard focus,
 * a finger on it, a hidden tab and an open panel pause it. Only the active action is focusable and clickable; the others
 * are inert. No live region: the automatic changes are not announced.
 */
export function NavSlot({ paused }: NavSlotProps) {
  const t = useCopy()
  const phases = SLOT_PHASES
  // the first render is the same on every load: phase 0, Цибуля
  const [active, setIndex] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  const timer = useRef<PhaseTimer | null>(null)

  useEffect(() => {
    const el = root.current!
    const clock = new PhaseTimer({ length: SLOT_PHASES.length, onPhase: setIndex })
    timer.current = clock
    const releaseTouch = () => clock.resume('touch')
    // back in the tab: the same phase and its remaining time, and a real hover or focus still holds it
    const visibility = () => {
      if (document.hidden) return clock.pause('hidden')
      if (el.matches(':hover')) clock.pause('hover')
      else clock.resume('hover')
      if (el.contains(document.activeElement) && keyboardFocus(document.activeElement)) clock.pause('focus')
      else clock.resume('focus')
      clock.resume('touch') // a finger cannot still be on the slot after leaving the tab
      clock.resume('hidden')
    }
    document.addEventListener('visibilitychange', visibility)
    document.addEventListener('pointerup', releaseTouch)
    document.addEventListener('pointercancel', releaseTouch)
    if (document.hidden) clock.pause('hidden')
    if (TEST_HOOKS && window.__nashiSlotFrozen) clock.pause('frozen')
    clock.start()
    return () => {
      clock.destroy()
      timer.current = null
      document.removeEventListener('visibilitychange', visibility)
      document.removeEventListener('pointerup', releaseTouch)
      document.removeEventListener('pointercancel', releaseTouch)
    }
  }, [])

  useEffect(() => {
    const clock = timer.current
    if (!clock) return
    if (paused) clock.pause('panel')
    else clock.resume('panel')
  }, [paused])

  const hold = (reason: string, on: boolean) => (on ? timer.current?.pause(reason) : timer.current?.resume(reason))
  const handlers = {
    onPointerEnter: (e: PointerEvent) => e.pointerType !== 'touch' && hold('hover', true),
    onPointerLeave: (e: PointerEvent) => e.pointerType !== 'touch' && hold('hover', false),
    onPointerDown: (e: PointerEvent) => e.pointerType === 'touch' && hold('touch', true),
    onFocus: (e: FocusEvent) => keyboardFocus(e.target as Element) && hold('focus', true),
    onBlur: (e: FocusEvent) => {
      const next = e.relatedTarget as Element | null
      if (!root.current?.contains(next) || !keyboardFocus(next)) hold('focus', false)
    },
  }

  return (
    <div ref={root} className="n-slot" data-testid="nav-slot" data-phase={phases[active].id} {...handlers}>
      {phases.map((phase, i) => {
        const on = i === active
        const label = t(phase.label)
        const common = {
          className: 'n-button n-button--icon n-slot__item',
          'data-slot': phase.id,
          'data-active': on,
          'aria-label': label,
          title: label,
          // inert keeps a fading action from taking a tap or Tab; tabIndex and aria-hidden for browsers without it
          inert: !on,
          tabIndex: on ? undefined : -1,
          'aria-hidden': on ? undefined : true,
        }
        const key = `${phase.id}-${i}`
        if (phase.href) {
          return (
            <a key={key} {...common} href={phase.href}>
              {phase.icon}
            </a>
          )
        }
        return (
          <Link key={key} {...common} to={phase.to!}>
            {phase.icon}
          </Link>
        )
      })}
    </div>
  )
}
