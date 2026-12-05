/**
 * The colour of a pin and of its dot (D-169, D-156), chosen here only: the server sends the facts (bits of /map/dots,
 * fields of the pin), the site picks one. Yellow — added by people (a moderated suggestion) — wins over light blue —
 * born in independent Ukraine: the year of birth of a suggestion is the suggester's word, and where the data came from
 * is what the owner wants seen. Otherwise the theme's own. The styles are in ui/map/map.css under `.n-marker--<tone>`.
 */
export type PinTone = 'submitted' | 'independence' | 'default'

export function pinTone(pin: { submitted?: boolean; independenceBorn?: boolean }): PinTone {
  if (pin.submitted) return 'submitted'
  if (pin.independenceBorn) return 'independence'
  return 'default'
}
