// Small inline icons in currentColor. They replace text symbols (▶ ▷ Ⅱ ×) that e-Ukraine may lack: one such character
// made the browser fetch the whole fallback face (Source Sans 3, 190 KB) just to draw it.

const svgProps = { viewBox: '0 0 24 24', width: '1em', height: '1em', 'aria-hidden': true, focusable: false } as const

/** Play: a rounded triangle. */
export function PlayIcon() {
  return (
    <svg {...svgProps} fill="currentColor">
      <path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.2-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z" />
    </svg>
  )
}

/** Stop: a rounded square. */
export function StopIcon() {
  return (
    <svg {...svgProps} fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  )
}

/** Close: a cross of two round-capped strokes. */
export function CloseIcon() {
  return (
    <svg {...svgProps} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  )
}
