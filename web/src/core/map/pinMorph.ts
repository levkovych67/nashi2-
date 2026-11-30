/**
 * How a dot flows into its pin and back (DOTS_PIN, D-108, D-109; the variants of map.pin-morph, D-113…D-116). The
 * keyframes are in ui/map/map.css under `.n-morph--<variant>`.
 */
export const PIN_MORPHS = ['BUBBLE', 'DROP', 'IRIS'] as const
export type PinMorph = (typeof PIN_MORPHS)[number]

/** A pin that stops being an avatar stays this long for its way back into the dot, then unmounts (D-109). */
export const MORPH_LEAVE_MS = 240

export const isPinMorph = (value: string): value is PinMorph => (PIN_MORPHS as readonly string[]).includes(value)
