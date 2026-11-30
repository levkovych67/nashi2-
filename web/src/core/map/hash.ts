/** FNV-1a, 32 bit: a stable, well spread number for a string (an id), the same in every browser and every run. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return h >>> 0
}
