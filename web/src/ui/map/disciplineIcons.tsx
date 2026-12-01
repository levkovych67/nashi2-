import type { BadgeIcon } from '../../core/map/pinBadge'

// The glyphs of the discipline badges on the pins (D-146) and of «Тип митця» in the filters (D-145): 24 px line
// drawings in currentColor, decorative (the discipline is in the name of the control around them). `bold` draws the
// same strokes heavier over a halo of --n-badge-halo, for a badge without a disc (map.pin-badge = BOLD_HALO, D-148).

const PATHS: Record<BadgeIcon, readonly string[]> = {
  // ♪: a note head, its stem and flag
  note: ['M8 18m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'M11 18v-14', 'M11 4c1.5 2.5 4 3.5 6 6'],
  // a brush with its tip (tabler brush)
  brush: ['M3 21v-4a4 4 0 1 1 4 4h-4', 'M21 3a16 16 0 0 0 -12.8 10.2', 'M21 3a16 16 0 0 1 -10.2 12.8', 'M10.6 9a9 9 0 0 1 4.4 4.4'],
  // a bust on its plinth
  bust: ['M12 8m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0', 'M6 18c0 -3.5 2.7 -6 6 -6s6 2.5 6 6', 'M4 21h16', 'M6 18h12'],
  // drawing compasses with the arc they draw
  compass: ['M12 3v2', 'M12 7m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0', 'M11 9l-5 12', 'M13 9l5 12', 'M7.5 17.5c3 1.4 6 1.4 9 0'],
  // a smiling theatre mask
  masks: ['M5 4h14v7a7 7 0 0 1 -14 0z', 'M9 9h.01', 'M15 9h.01', 'M9 13c1.6 1.4 4.4 1.4 6 0'],
  // a clapperboard
  clapper: ['M4 11h16v8a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1z', 'M4 11l-0.6 -3.4l15.4 -2.7l0.6 3.4z', 'M8.5 7.2l2.1 3', 'M13.5 6.3l2.1 3'],
  // an open book
  book: ['M3 5a1 1 0 0 1 1 -1h5a3 3 0 0 1 3 3v13a2 2 0 0 0 -2 -2h-6a1 1 0 0 1 -1 -1z', 'M21 5a1 1 0 0 0 -1 -1h-5a3 3 0 0 0 -3 3v13a2 2 0 0 1 2 -2h6a1 1 0 0 0 1 -1z'],
  // a screen with pixels on it
  pixel: ['M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10a1 1 0 0 1 1 -1z', 'M9 20h6', 'M12 16v4', 'M8 8h2v2h-2z', 'M14 10h2v2h-2z'],
}

/** The glyph of a discipline badge, in currentColor; decorative. */
export function DisciplineGlyph({ icon, bold = false, size = 24 }: { icon: BadgeIcon; bold?: boolean; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={bold ? 3 : 2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      data-icon={icon}
    >
      {bold && (
        <g style={{ stroke: 'var(--n-badge-halo)' }} strokeWidth={7}>
          {PATHS[icon].map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
      )}
      {PATHS[icon].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}
