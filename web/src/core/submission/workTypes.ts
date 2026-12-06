import type { components } from '../../api/types.gen'

export type Discipline = components['schemas']['Discipline']
export type WorkType = components['schemas']['WorkType']

/**
 * The work types each discipline may name (D-161), the same table as the backend `DisciplineWorkTypes`. `OTHER` goes
 * with any discipline. Literature has covers and links only, video only links: no type takes those files.
 */
export const WORK_TYPES: Record<Discipline, readonly WorkType[]> = {
  MUSIC: ['SONG', 'SINGLE', 'ALBUM', 'COMPOSITION'],
  PAINTING: ['PAINTING', 'EXHIBITION'],
  SCULPTURE: ['SCULPTURE', 'EXHIBITION'],
  ARCHITECTURE_DESIGN: ['BUILDING', 'OTHER'],
  ACTING: ['ROLE', 'FILM', 'PLAY'],
  DIRECTING: ['FILM', 'PLAY'],
  LITERATURE: ['BOOK', 'POETRY', 'PLAY'],
  DIGITAL_MEDIA: ['MEDIA_WORK'],
}

/** The types that may carry an uploaded track; a picture (a cover, a still, a poster) goes with any. */
export const AUDIO_WORK_TYPES: readonly WorkType[] = ['SONG', 'SINGLE', 'ALBUM', 'COMPOSITION']

/** The types of these disciplines in their order (the main one's first), without repeats, and `OTHER` last. */
export function allowedWorkTypes(disciplines: readonly Discipline[]): WorkType[] {
  const out = new Set<WorkType>()
  for (const d of disciplines) for (const type of WORK_TYPES[d] ?? []) out.add(type)
  out.delete('OTHER')
  return [...out, 'OTHER']
}

export const takesAudio = (type: WorkType | '' | null | undefined) => !!type && AUDIO_WORK_TYPES.includes(type)
