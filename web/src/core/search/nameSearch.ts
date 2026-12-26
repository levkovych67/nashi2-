// The search by name (D-175), as the backend does it (Names.normalize, MusicianQueryService): the same normalized form
// of a name, the query's words, the rank of sort=RELEVANCE (for the mock API) and the parts of a name to mark.

const DROPPED = /[«»"„“”'’ʼ‘`\u0301]/
const SPACE = /\s/

/** A character of a name: what the search compares, and where it is in the name as written. */
interface Mapped {
  text: string
  /** For every character of `text`, the index in the name of the character it came from. */
  at: number[]
}

// The normalized form with the way back to the original: lower case, without quotes, apostrophes and the stress mark,
// runs of spaces as one, no space at the start.
function mapName(name: string): Mapped {
  let text = ''
  const at: number[] = []
  const source = name.normalize('NFC')
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]!
    if (DROPPED.test(ch)) continue
    if (SPACE.test(ch)) {
      if (text === '' || text.endsWith(' ')) continue
      text += ' '
      at.push(i)
      continue
    }
    for (const low of ch.toLowerCase()) {
      text += low
      for (let k = 0; k < low.length; k++) at.push(i)
    }
  }
  return { text, at }
}

/** The form of a name the search compares: the backend's `nameNormalized`. */
export const normalizeName = (name: string): string => mapName(name).text.trimEnd()

/** The words of a query: its normalized form split at the spaces. */
export const searchWords = (query: string): string[] => normalizeName(query).split(' ').filter(Boolean)

const startsWord = (text: string, i: number) => i === 0 || text[i - 1] === ' ' || text[i - 1] === '-'

// Where a word is in a normalized name: at the start of one of its words if it can be, else its first occurrence.
function findWord(text: string, word: string): number {
  let first = -1
  for (let i = text.indexOf(word); i >= 0; i = text.indexOf(word, i + 1)) {
    if (startsWord(text, i)) return i
    if (first < 0) first = i
  }
  return first
}

/**
 * The rank of a name for a query, as `sort=RELEVANCE` orders them: 0 — the name starts with the whole query; 1 — every
 * word of the query starts a word of the name; 2 — the rest.
 */
export function searchRank(name: string, words: readonly string[]): 0 | 1 | 2 {
  const text = normalizeName(name)
  if (text.startsWith(words.join(' '))) return 0
  return words.every((w) => startsWord(text, findWord(text, w)) && findWord(text, w) >= 0) ? 1 : 2
}

export interface NamePart {
  text: string
  /** A part the query found: shown stronger than the rest. */
  match: boolean
}

/** A name cut into the parts the query's words found and the parts between them, in the name's own letters. */
export function highlightName(name: string, words: readonly string[]): NamePart[] {
  const source = name.normalize('NFC')
  const { text, at } = mapName(source)
  const hit = new Array<boolean>(source.length).fill(false)
  for (const word of words) {
    const i = findWord(text, word)
    if (i < 0) continue
    // through to the last character the match came from, with the ignored ones between (an apostrophe, a stress mark)
    for (let k = at[i]!; k <= at[i + word.length - 1]!; k++) hit[k] = true
  }
  // a stress mark right after a marked letter belongs to it
  for (let k = 1; k < source.length; k++) if (source[k] === '\u0301' && hit[k - 1]) hit[k] = true
  const parts: NamePart[] = []
  for (let k = 0; k < source.length; k++) {
    const last = parts[parts.length - 1]
    if (last && last.match === hit[k]) last.text += source[k]
    else parts.push({ text: source[k]!, match: hit[k]! })
  }
  return parts.length > 0 ? parts : [{ text: source, match: false }]
}
