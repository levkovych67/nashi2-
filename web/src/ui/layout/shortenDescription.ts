/** The whitespace set of the rule: exactly these characters, the same class as in Java's `Descriptions.WHITESPACE`. */
const WHITESPACE = '[ \\t\\n\\r\\u00A0]'
// The lookbehind keeps the trailing match from starting in the middle of a run (no quadratic scan), as in Java.
const TRIM = new RegExp(`^${WHITESPACE}+|(?<!${WHITESPACE})${WHITESPACE}+$`, 'g')
const TRAILING = /[ \t\n\r\u00A0,;:.\-–—]+$/
const MAX = 160

/**
 * The 160-character rule for descriptions, the twin of the backend's `Descriptions.shorten`; both run
 * contracts/test-vectors/shorten-description.json. `null` for empty or whitespace-only text.
 */
export function shortenDescription(text: string): string | null {
  const trimmed = text.replace(TRIM, '')
  if (trimmed === '') return null
  if (trimmed.length <= MAX) return trimmed
  let head = trimmed.slice(0, MAX - 1)
  const lastSpace = head.lastIndexOf(' ')
  if (lastSpace >= 0) head = head.slice(0, lastSpace)
  const last = head.charCodeAt(head.length - 1)
  if (last >= 0xd800 && last <= 0xdbff) head = head.slice(0, -1)
  return `${head.replace(TRAILING, '')}…`
}
