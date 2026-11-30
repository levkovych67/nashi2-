/** A size token in px, read from the page; `fallback` where there are no tokens (unit tests). */
function tokenPx(name: string, fallback: number): number {
  const value = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name))
  return Number.isFinite(value) && value > 0 ? value : fallback
}

export interface PinMetrics {
  /** Diameter of the pin's face (--n-size-pin-md): what the morph scales from the dot's size (D-108). */
  face: number
  /** Least distance between two avatars (D-106): the touch target, so they never overlap, and at least the face with air. */
  footprint: number
}

/** The pin sizes of the design tokens; they do not change with the theme. */
export function readPinMetrics(): PinMetrics {
  const face = tokenPx('--n-size-pin-md', 36)
  return { face, footprint: Math.max(tokenPx('--n-size-touch-min', 44), face + 8) }
}
