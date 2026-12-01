import type { components } from '../../api/types.gen'
import type { CopyFn, CopyKey } from '../i18n/copy'

type S = components['schemas']
type Discipline = S['Discipline']

/** The main discipline of an artist: the first (D-137); an artist of phase 1 without any makes music. */
export const mainDiscipline = (disciplines: readonly Discipline[] | undefined): Discipline => disciplines?.[0] ?? 'MUSIC'

const lower = (word: string) => word.charAt(0).toLocaleLowerCase('uk') + word.slice(1)

/** «а», «б і в», «а, б й в»: the Ukrainian «й» after a vowel. */
function joined(words: string[]): string {
  if (words.length <= 1) return words.join('')
  const last = words[words.length - 1]
  const head = words.slice(0, -1).join(', ')
  return `${head} ${/[аеєиіїоуюя]$/i.test(head) ? 'й' : 'і'} ${last}`
}

/**
 * What kind of artist the profile names (D-139): «Художниця», «Поет і художник», «Гурт». A person by the nouns of their
 * disciplines (at most three, the main one first) in their gender; without a known gender the masculine, as before.
 */
export function artistKind(
  artist: { kind: S['MusicianKind']; disciplines?: readonly Discipline[]; gender?: S['Gender'] | null },
  t: CopyFn,
): string {
  if (artist.kind === 'BAND') return t('musician.kind.BAND')
  const disciplines = artist.disciplines?.length ? artist.disciplines.slice(0, 3) : (['MUSIC'] as Discipline[])
  const nouns = disciplines.map((d) =>
    t((artist.gender === 'FEMALE' ? `musician.discipline.${d}.FEMALE` : `musician.discipline.${d}`) as CopyKey),
  )
  return joined(nouns.map((noun, i) => (i === 0 ? noun : lower(noun))))
}
