// Icons of the top bar: «Останні» and the kinds of its rows.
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

const Line = ({ children }: { children: ReactNode }) => <svg {...line}>{children}</svg>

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
