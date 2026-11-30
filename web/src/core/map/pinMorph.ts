/**
 * How a dot flows into its pin and back (DOTS_PIN, D-108, D-109; the variants of map.pin-morph, D-113…D-116). The
 * keyframes are in ui/map/map.css under `.n-morph--<variant>`.
 */
export const PIN_MORPHS = ['BUBBLE', 'DROP', 'IRIS'] as const
export type PinMorph = (typeof PIN_MORPHS)[number]

/**
 * A pin that stops being an avatar stays this long for its way back into the dot, then unmounts (D-109); the exit
 * keyframes in map.css last as long. BUBBLE and DROP run at half speed (owner, 2026-11-30 / 2026-12-01).
 */
export const MORPH_LEAVE_MS: Readonly<Record<PinMorph, number>> = { BUBBLE: 480, DROP: 480, IRIS: 240 }

/**
 * The longest way out of the dot, stagger included (map.css): BUBBLE 1080 ms + 2× the 0–100 ms stagger, DROP (half
 * speed) 1200 ms + 2×, IRIS 520 ms + 1×. The design admin's preview waits this long before it plays back.
 */
export const MORPH_ENTER_MS: Readonly<Record<PinMorph, number>> = { BUBBLE: 1280, DROP: 1400, IRIS: 620 }

export const isPinMorph = (value: string): value is PinMorph => (PIN_MORPHS as readonly string[]).includes(value)
