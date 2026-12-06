import { describe, expect, it } from 'vitest'
import { createProfileSchema, PROFILE_LIMITS, type ProfileValues } from './profileSchema'
import { fieldErrors } from './schema'
import { allowedWorkTypes, takesAudio } from './workTypes'

// The cases of the backend SubmissionProfileValidatorTest (ProfileRequests.painter() and its changes), same field keys.
const NOW = new Date('2026-12-06T10:00:00Z')
const schema = createProfileSchema(PROFILE_LIMITS, () => NOW)
const PORTRAIT = 'PPPPPPPPPPPPPPPPPPPPPP'
const PAINTING = 'WWWWWWWWWWWWWWWWWWWWWW'

type Work = ProfileValues['works'][number]
const work = (type: Work['type'], uploadId: string | null, url: string | null): Work => ({ type, title: 'Назва', year: 2020, uploadId, url, description: null })

function painter(): ProfileValues {
  return {
    relation: 'SELF',
    kind: 'PERSON',
    disciplines: ['PAINTING'],
    name: 'Марія Степова',
    originPlaceId: 'Q36036',
    birthPlaceId: null,
    birthYear: 1994,
    summary: 'Художниця пише великі полотна про степ і море.',
    biography: 'Народилася у Львові.\n\nВчилася в академії мистецтв.',
    genres: ['пейзаж'],
    portraitUploadId: PORTRAIT,
    photoUploadIds: [],
    works: [{ type: 'PAINTING', title: 'Степ', year: 2021, uploadId: PAINTING, url: null, description: 'олія, полотно' }],
    links: ['https://www.instagram.com/maria'],
    youtubeChannelUrl: null,
    wikipediaUrl: null,
    contactEmail: 'maria@example.com',
    consentPublish: true,
    rightsConfirmed: true,
    consentVersion: '2026-12',
    faxNumber: '',
  }
}

const fields = (v: Partial<ProfileValues>) => Object.keys(fieldErrors(schema, { ...painter(), ...v }))

describe('profile schema = SubmissionProfileValidator (02-contracts 2.10, D-159)', () => {
  it('a full painter profile is valid', () => {
    expect(fieldErrors(schema, painter())).toEqual({})
  })

  it('names the required fields and the consents', () => {
    const v = fieldErrors(schema, {
      ...painter(),
      relation: undefined,
      kind: undefined,
      name: ' ',
      portraitUploadId: '',
      contactEmail: '',
      consentPublish: false,
      rightsConfirmed: false,
      consentVersion: '',
    })
    expect(Object.keys(v)).toEqual(expect.arrayContaining(['relation', 'kind', 'name', 'portraitUploadId', 'contactEmail', 'consentPublish', 'rightsConfirmed', 'consentVersion']))
    expect(v.consentPublish).toBe('submit.error.consent')
    expect(v.rightsConfirmed).toBe('profile.error.rights')
  })

  it('disciplines are one to three without repeats', () => {
    expect(fields({ disciplines: [] })).toContain('disciplines')
    expect(fields({ disciplines: ['PAINTING', 'MUSIC', 'ACTING', 'LITERATURE'] })).toContain('disciplines')
    expect(fieldErrors(schema, { ...painter(), disciplines: ['PAINTING', 'PAINTING'] }).disciplines).toBe('profile.error.disciplinesRepeat')
  })

  it('birth place and year are for a person only, and the years are bounded', () => {
    expect(fields({ kind: 'BAND', birthPlaceId: 'Q465104' })).toEqual(expect.arrayContaining(['birthPlaceId', 'birthYear']))
    expect(fields({ birthYear: 2027 })).toEqual(['birthYear'])
    expect(fields({ birthYear: 1899 })).toEqual(['birthYear'])
    expect(fields({ birthYear: 2026 })).toEqual([])
  })

  it('text limits', () => {
    expect(fields({ summary: 'короткий', biography: 'б'.repeat(6001), genres: ['а'], name: 'Я' })).toEqual(
      expect.arrayContaining(['summary', 'biography', 'genres[0]', 'name']),
    )
  })

  it('work types follow the disciplines', () => {
    expect(fields({ works: [work('SONG', null, 'https://example.org/a'), work('EXHIBITION', null, 'https://example.org/b'), work('OTHER', null, 'https://example.org/c')] })).toEqual(['works[0].type'])
    expect(
      fields({ disciplines: ['ACTING', 'DIRECTING'], works: [work('ROLE', null, 'https://example.org/a'), work('FILM', null, 'https://example.org/b'), work('BOOK', null, 'https://example.org/c')] }),
    ).toEqual(['works[2].type'])
    expect(allowedWorkTypes(['LITERATURE'])).toEqual(['BOOK', 'POETRY', 'PLAY', 'OTHER'])
    expect(allowedWorkTypes(['DIGITAL_MEDIA'])).toEqual(['MEDIA_WORK', 'OTHER'])
    // the main discipline's types first, no repeats
    expect(allowedWorkTypes(['DIRECTING', 'ACTING'])).toEqual(['FILM', 'PLAY', 'ROLE', 'OTHER'])
    expect(['SONG', 'SINGLE', 'ALBUM', 'COMPOSITION'].every((t) => takesAudio(t as Work['type']))).toBe(true)
    expect(takesAudio('PAINTING')).toBe(false)
  })

  it('each work has a file or a link and its own limits', () => {
    const v = fields({
      works: [
        { type: 'PAINTING', title: 'Без файла', year: null, uploadId: null, url: null, description: null },
        { type: 'PAINTING', title: 'Погане посилання', year: 2020, uploadId: null, url: 'ftp://x', description: null },
        { type: 'PAINTING', title: 'Рік', year: 1799, uploadId: null, url: 'https://example.org', description: null },
        { type: 'PAINTING', title: '', year: 2020, uploadId: null, url: 'https://example.org', description: 'о'.repeat(301) },
      ],
    })
    expect(v.sort()).toEqual(['works[0].url', 'works[1].url', 'works[2].year', 'works[3].description', 'works[3].title'])
  })

  it('at most twelve works and four photos; none is not enough', () => {
    const many = Array.from({ length: 13 }, (_, i) => work('PAINTING', null, `https://example.org/${i}`))
    expect(fields({ works: many, photoUploadIds: ['a', 'b', 'c', 'd', 'e'] }).sort()).toEqual(['photoUploadIds', 'works'])
    expect(fields({ works: [] })).toEqual(['works'])
  })

  it('links may be any platform but must be http', () => {
    expect(fields({ links: ['https://my-gallery.example/', 'javascript:alert(1)'], youtubeChannelUrl: 'https://vimeo.com/x', wikipediaUrl: 'https://ru.wikipedia.org/wiki/X' })).toEqual([
      'links[1]', 'youtubeChannelUrl', 'wikipediaUrl',
    ])
    expect(fields({ links: [] })).toEqual(['links'])
  })

  it('contact e-mail and consent version', () => {
    expect(fields({ contactEmail: 'not an email', consentVersion: 'v 1' })).toEqual(['contactEmail', 'consentVersion'])
    expect(fields({ contactEmail: 'anna@localhost' })).toEqual(['contactEmail'])
    expect(fields({ contactEmail: 'anna@example.com' })).toEqual([])
  })
})

describe('profile schema: the rules on the uploads it knows (validateUploads)', () => {
  const image = (bytes = 10) => ({ kind: 'IMAGE' as const, bytes })
  const audio = (bytes = 10) => ({ kind: 'AUDIO' as const, bytes })

  it('a portrait and a painting that are images pass', () => {
    expect(fieldErrors(schema, { ...painter(), files: { [PORTRAIT]: image(), [PAINTING]: image() } })).toEqual({})
  })

  it('a repeated upload is named by field', () => {
    const v = fieldErrors(schema, { ...painter(), photoUploadIds: [PORTRAIT], files: { [PORTRAIT]: image(), [PAINTING]: image() } })
    expect(v).toEqual({ 'photoUploadIds[0]': 'profile.error.uploadRepeat' })
  })

  it('a track goes only with a music work, and never as the portrait', () => {
    const v = fieldErrors(schema, { ...painter(), files: { [PORTRAIT]: audio(), [PAINTING]: audio() } })
    expect(v).toEqual({ portraitUploadId: 'profile.error.imageOnly', 'works[0].uploadId': 'profile.error.trackOnlyMusic' })
    const musician = { ...painter(), disciplines: ['MUSIC' as const], works: [work('SONG', PAINTING, null)] }
    expect(fieldErrors(schema, { ...musician, files: { [PORTRAIT]: image(), [PAINTING]: audio() } })).toEqual({})
  })

  it('at most five tracks and 150 MB together', () => {
    const ids = Array.from({ length: 6 }, (_, i) => `T${i}`)
    const files = Object.fromEntries([[PORTRAIT, image()], ...ids.map((id) => [id, audio(26 * 1024 * 1024)])])
    const v = fieldErrors(schema, { ...painter(), disciplines: ['MUSIC'], works: ids.map((id) => work('SONG', id, null)), files })
    // the first message on `works` wins: too many tracks
    expect(v).toEqual({ works: 'profile.error.tracksMax' })
    const five = ids.slice(0, 5)
    const big = Object.fromEntries([[PORTRAIT, image()], ...five.map((id) => [id, audio(31 * 1024 * 1024)])])
    expect(fieldErrors(schema, { ...painter(), disciplines: ['MUSIC'], works: five.map((id) => work('SONG', id, null)), files: big })).toEqual({ works: 'profile.error.filesTotal' })
  })
})
