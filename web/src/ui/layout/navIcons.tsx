// Icons of the top bar: the rotating slot (ROTATING-NAV-BUTTON-PROMPT.md section 5) and the kinds of «Останні» rows.
// Inline SVG in currentColor, decorative: the name is on the link or button around them.

import type { ReactNode } from 'react'

const line = {
  viewBox: '0 0 24 24',
  width: 24,
  height: 24,
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const

/** A 24 px line icon in currentColor, decorative (the name is on the control around it). */
export const Line = ({ children }: { children: ReactNode }) => <svg {...line}>{children}</svg>

/** «Про проєкт», the slot's last phase: a question mark in a circle (tabler help-circle). */
export const HelpIcon = () => (
  <Line>
    <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0" />
    <path d="M12 16v.01" />
    <path d="M12 13a2 2 0 0 0 .914 -3.782a1.98 1.98 0 0 0 -2.414 .483" />
  </Line>
)

/** Цибуля: the onion of the Є.Дріл slot. */
export const TsybuliaIcon = () => (
  <Line>
    <path d="M10 7C10 5 8 3 7 2M12 7V2M14 7c0-2 2-4 3-5" />
    <path d="M10 7c-1 3-6 4-6 8a8 6 0 0 0 16 0c0-4-5-5-6-8Z" />
    <path d="M10 8c0 3-2 5-2 8 0 2 2 5 4 5s4-3 4-5c0-3-2-5-2-8M12 9v12" />
  </Line>
)

/** Suggesting a musician: the top bar's own round button (tabler plus). */
export const PlusIcon = () => (
  <Line>
    <path d="M5 12h14" />
    {/* the vertical stroke turns down onto the horizontal one: «+» becomes «−» while the suggestion window is open (D-122) */}
    <path className="n-plus__v" d="M12 5v14" />
  </Line>
)

/** Дріл Мото: the rider of the Є.Дріл slot. */
export const MotoIcon = () => (
  <Line>
    <circle cx="6" cy="17" r="3" />
    <circle cx="18" cy="17" r="3" />
    <path d="M6 17l3.5 -6h4l2 6m-7 -1h6m-3 -5l2.5 -3h2.5l1 3" />
    <path d="M10 11l-1 -3l2 -2h2.5" />
    <path d="M12 6a2.25 2.25 0 1 0 -2.25 -2.25a2.25 2.25 0 0 0 2.25 2.25z" />
    <path d="M10 3.75h2.5" />
  </Line>
)

/** Галичина: the original geometry of the company mark. */
export const GalychynaIcon = () => (
  <svg viewBox="27 28 350 350" width={24} height={24} fill="currentColor" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
    <rect x="27" y="28" width="350" height="39" />
    <rect x="27" y="28" width="39" height="350" />
    <rect x="27" y="339" width="194" height="39" />
    <rect x="237" y="339" width="140" height="39" />
    <rect x="338" y="28" width="39" height="117" />
    <rect x="338" y="183" width="39" height="195" />
    <rect x="105" y="106" width="194" height="39" />
    <rect x="183" y="106" width="38" height="272" />
    <rect x="237" y="183" width="140" height="39" />
  </svg>
)

/** «Останні»: a bell (tabler bell). */
export const BellIcon = () => (
  <Line>
    <path d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6" />
    <path d="M9 17v1a3 3 0 0 0 6 0v-1" />
  </Line>
)

/** A project news item: a megaphone (tabler speakerphone). */
export const NewsIcon = () => (
  <Line>
    <path d="M18 8a3 3 0 0 1 0 6" />
    <path d="M10 8v11a1 1 0 0 1 -1 1h-1a1 1 0 0 1 -1 -1v-5" />
    <path d="M12 8l4.524 -3.77a.9 .9 0 0 1 1.476 .692v12.156a.9 .9 0 0 1 -1.476 .692l-4.524 -3.77h-8a1 1 0 0 1 -1 -1v-4a1 1 0 0 1 1 -1h8" />
  </Line>
)

/** An update: sparkles (tabler sparkles). */
export const UpdateIcon = () => (
  <Line>
    <path d="M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2zm-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6z" />
  </Line>
)

/** A theme: a palette (tabler palette). */
export const ThemeIcon = () => (
  <Line>
    <path d="M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25" />
    <circle cx="8.5" cy="10.5" r="1" />
    <circle cx="12.5" cy="7.5" r="1" />
    <circle cx="16.5" cy="10.5" r="1" />
  </Line>
)

/** A new section: panels of a layout (tabler layout-dashboard). */
export const SectionIcon = () => (
  <Line>
    <path d="M4 4h6v8h-6zM4 16h6v4h-6zM14 12h6v8h-6zM14 4h6v4h-6z" />
  </Line>
)

/** A musician new on the map: a pair of notes (tabler music). */
export const MusicianIcon = () => (
  <Line>
    <path d="M3 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M13 17a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M9 17v-13h10v13M9 8h10" />
  </Line>
)
