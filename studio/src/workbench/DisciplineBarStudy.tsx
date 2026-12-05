import { useState } from 'react'

// map.discipline-bar (D-153): the buttons of the artist types at the bottom of the map, in the three looks the owner
// compares. The glyphs are those of the site's pin badges (web/src/ui/map/disciplineIcons.tsx, D-146); the names are
// the site's (discipline.* and discipline.short.* in web/src/core/i18n/defaults.uk.ts). On the site a press toggles the
// discipline in the map's filter («Тип митця», ?discipline=); this prototype has no disciplines, so it shows the look.

const DISCIPLINES = [
  {
    id: 'MUSIC',
    name: 'Музика',
    short: 'Музика',
    paths: ['M8 18m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0', 'M11 18v-14', 'M11 4c1.5 2.5 4 3.5 6 6'],
  },
  {
    id: 'PAINTING',
    name: 'Живопис і графіка',
    short: 'Живопис',
    paths: [
      'M3 21v-4a4 4 0 1 1 4 4h-4',
      'M21 3a16 16 0 0 0 -12.8 10.2',
      'M21 3a16 16 0 0 1 -10.2 12.8',
      'M10.6 9a9 9 0 0 1 4.4 4.4',
    ],
  },
  {
    id: 'SCULPTURE',
    name: 'Скульптура',
    short: 'Скульптура',
    paths: [
      'M12 8m-3.5 0a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0',
      'M6 18c0 -3.5 2.7 -6 6 -6s6 2.5 6 6',
      'M4 21h16',
      'M6 18h12',
    ],
  },
  {
    id: 'ARCHITECTURE_DESIGN',
    name: 'Архітектура й дизайн',
    short: 'Архітектура',
    paths: [
      'M12 3v2',
      'M12 7m-2 0a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
      'M11 9l-5 12',
      'M13 9l5 12',
      'M7.5 17.5c3 1.4 6 1.4 9 0',
    ],
  },
  {
    id: 'ACTING',
    name: 'Акторство',
    short: 'Акторство',
    paths: ['M5 4h14v7a7 7 0 0 1 -14 0z', 'M9 9h.01', 'M15 9h.01', 'M9 13c1.6 1.4 4.4 1.4 6 0'],
  },
  {
    id: 'DIRECTING',
    name: 'Режисура',
    short: 'Режисура',
    paths: [
      'M4 11h16v8a1 1 0 0 1 -1 1h-14a1 1 0 0 1 -1 -1z',
      'M4 11l-0.6 -3.4l15.4 -2.7l0.6 3.4z',
      'M8.5 7.2l2.1 3',
      'M13.5 6.3l2.1 3',
    ],
  },
  {
    id: 'LITERATURE',
    name: 'Література',
    short: 'Література',
    paths: [
      'M3 5a1 1 0 0 1 1 -1h5a3 3 0 0 1 3 3v13a2 2 0 0 0 -2 -2h-6a1 1 0 0 1 -1 -1z',
      'M21 5a1 1 0 0 0 -1 -1h-5a3 3 0 0 0 -3 3v13a2 2 0 0 1 2 -2h6a1 1 0 0 0 1 -1z',
    ],
  },
  {
    id: 'DIGITAL_MEDIA',
    name: 'Цифрові медіа',
    short: 'Медіа',
    paths: [
      'M4 4h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10a1 1 0 0 1 1 -1z',
      'M9 20h6',
      'M12 16v4',
      'M8 8h2v2h-2z',
      'M14 10h2v2h-2z',
    ],
  },
]

function Glyph({ paths, size }: { paths: string[]; size: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  )
}

export function DisciplineBarStudy({ variant }: { variant: string }) {
  const [pressed, setPressed] = useState<string[]>([])
  const toggle = (id: string) =>
    setPressed((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id],
    )
  return (
    <div
      className={'ms-disciplines ms-disciplines--' + variant.toLowerCase()}
      data-testid="discipline-bar"
      data-bar-variant={variant}
    >
      <div
        className="ms-disciplines__track"
        role="group"
        aria-label="Типи митців"
      >
        {DISCIPLINES.map((d) => (
          <button
            key={d.id}
            type="button"
            aria-pressed={pressed.includes(d.id)}
            aria-label={d.name}
            title={variant === 'ICON_ROW' ? d.name : undefined}
            onClick={() => toggle(d.id)}
          >
            <Glyph
              paths={d.paths}
              size={variant === 'CHIPS' ? 18 : variant === 'DOCK' ? 22 : 24}
            />
            {variant !== 'ICON_ROW' && <span>{d.short}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}
